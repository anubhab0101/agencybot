import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { NemotronClient } from '@agencybot/ai-engine';
import { NormalizedMessage } from './message-normalizer.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

export interface MediaProcessingResult {
  processedText: string;
  requiresDeferral: boolean;
  deferralMessage?: string;
  imageAnalysis?: string;
  notifyAdmin: boolean;
  adminNotice?: string;
}

@Injectable()
export class MediaHandler {
  private readonly logger = new Logger(MediaHandler.name);
  private readonly nemotron = new NemotronClient();

  constructor(private readonly realtimeGateway: RealtimeGateway) {}

  /**
   * Routes inbound media:
   * - Image -> Analyzes with Nemotron VL
   * - Audio / Video / Document -> Polite deferral message + admin notification
   */
  async handleInboundMedia(
    message: NormalizedMessage,
    conversationId: string
  ): Promise<MediaProcessingResult> {
    const { contentType, media, text } = message;

    // 1. Image handling with Nemotron VL
    if (contentType === 'IMAGE') {
      try {
        let imageUrl = media?.url;
        let imageBase64 = media?.base64;

        // Local Baileys uploads are stored as relative `/uploads/...` paths, which
        // Nemotron VL cannot fetch over HTTP. Load them from disk as base64 instead.
        if (!imageBase64 && imageUrl && imageUrl.startsWith('/uploads/')) {
          const uploadsRoot = path.resolve(process.cwd(), 'uploads');
          const resolvedPath = path.resolve(process.cwd(), imageUrl.replace(/^\/+/, ''));
          if (resolvedPath.startsWith(uploadsRoot) && fs.existsSync(resolvedPath)) {
            imageBase64 = fs.readFileSync(resolvedPath).toString('base64');
            imageUrl = undefined;
          }
        } else if (imageBase64 && imageUrl && !imageUrl.startsWith('https://')) {
          imageUrl = undefined;
        }

        if (!imageUrl && !imageBase64) {
          return {
            processedText: text || '[Customer sent an image without accessible URL]',
            requiresDeferral: false,
            notifyAdmin: false,
          };
        }

        this.logger.log(
          `Dispatching image to Nemotron VL for customer ${message.senderExternalId}`
        );

        const prompt = text
          ? `Customer sent this image along with the note: "${text}". Analyze what is shown in the image (product, damaged item, receipt, inquiry, model number, style, etc.) and describe it thoroughly so customer support can respond.`
          : 'Analyze this image sent by the customer in chat. Identify any items, products, visible text, labels, or issues shown, and summarize what the customer likely needs.';

        const analysisResult = await this.nemotron.analyzeImage({
          imageUrl,
          imageBase64,
          mimeType: (media?.mimeType || 'image/jpeg').split(';')[0]!.trim(),
          prompt,
        });

        const imageAnalysis = analysisResult.analysis;
        this.logger.log(`Nemotron VL Analysis complete: ${imageAnalysis.slice(0, 100)}...`);

        const enrichedText = text
          ? `${text}\n\n[Customer attached an image. Visual analysis: ${imageAnalysis}]`
          : `[Customer attached an image. Visual analysis: ${imageAnalysis}]`;

        return {
          processedText: enrichedText,
          requiresDeferral: false,
          imageAnalysis,
          notifyAdmin: false,
        };
      } catch (err: any) {
        this.logger.error(
          `Failed to analyze customer image with the configured AI provider: ${err?.message || err}`,
        );
        return {
          processedText: text
            ? `${text}\n[Customer attached an image that could not be visually parsed]`
            : '[Customer attached an image]',
          requiresDeferral: false,
          notifyAdmin: false,
        };
      }
    }

    // 2. Audio / Voice Note handling (Telegram TinyASR web/API -> Groq Whisper -> OpenAI Whisper -> deferral)
    if (contentType === 'AUDIO') {
      const transcript = await this.transcribeAudioMessage(media?.url, media?.mimeType);
      if (transcript) {
        this.logger.log(`Voice note transcribed (${transcript.length} chars) for ${message.senderExternalId}`);
        return {
          processedText: `[Customer voice note]: "${transcript}"`,
          requiresDeferral: false,
          notifyAdmin: false,
        };
      }

      const deferralMessage =
        'Thank you for sharing your audio message! Our team has received it and will listen to it shortly. In the meantime, please feel free to type your question here.';

      const adminNotice = `Voice note received from ${message.senderExternalId} (${message.channelType}). Review required.`;

      this.realtimeGateway.emitHumanTakeoverAlert(message.businessId, {
        conversationId,
        type: 'MEDIA_REVIEW',
        mediaType: 'AUDIO',
        mediaUrl: media?.url,
        senderExternalId: message.senderExternalId,
        message: adminNotice,
      });

      return {
        processedText: '[Customer sent a voice message / audio note]',
        requiresDeferral: true,
        deferralMessage,
        notifyAdmin: true,
        adminNotice,
      };
    }

    // 3. Video handling
    if (contentType === 'VIDEO') {
      const deferralMessage =
        'Thank you for sending the video! Our team has been notified and will review it shortly. If you have any specific questions about it, feel free to text them here!';

      const adminNotice = `Video clip received from ${message.senderExternalId}. Please review in the media inbox.`;

      this.realtimeGateway.emitHumanTakeoverAlert(message.businessId, {
        conversationId,
        type: 'MEDIA_REVIEW',
        mediaType: 'VIDEO',
        mediaUrl: media?.url,
        senderExternalId: message.senderExternalId,
        message: adminNotice,
      });

      return {
        processedText: text
          ? `${text}\n[Customer sent a video]`
          : '[Customer sent a video]',
        requiresDeferral: true,
        deferralMessage,
        notifyAdmin: true,
        adminNotice,
      };
    }

    // 4. Document / PDF handling
    if (contentType === 'DOCUMENT') {
      const deferralMessage =
        'Thank you for sharing this document! We have received it and an agent will review it shortly.';

      const adminNotice = `Document "${media?.fileName || 'Attachment'}" received from ${message.senderExternalId}.`;

      this.realtimeGateway.emitHumanTakeoverAlert(message.businessId, {
        conversationId,
        type: 'MEDIA_REVIEW',
        mediaType: 'DOCUMENT',
        mediaUrl: media?.url,
        fileName: media?.fileName,
        senderExternalId: message.senderExternalId,
        message: adminNotice,
      });

      return {
        processedText: text
          ? `${text}\n[Customer attached document: ${media?.fileName || 'Document'}]`
          : `[Customer attached document: ${media?.fileName || 'Document'}]`,
        requiresDeferral: true,
        deferralMessage,
        notifyAdmin: true,
        adminNotice,
      };
    }

    // 5. Default text / location / interactive
    return {
      processedText: text || '',
      requiresDeferral: false,
      notifyAdmin: false,
    };
  }

  /**
   * Transcribes inbound WhatsApp/IG voice notes using:
   * 1) Telegram TinyASR web/cloud endpoint (TINYASR_API_URL, optional TINYASR_API_KEY)
   *    from https://github.com/dkaraush/tinyasr
   * 2) Groq Whisper (GROQ_API_KEY -> whisper-large-v3-turbo)
   * 3) OpenAI Whisper (OPENAI_API_KEY -> whisper-1)
   */
  private async transcribeAudioMessage(
    audioUrl?: string,
    mimeType?: string,
  ): Promise<string | null> {
    if (!audioUrl) return null;

    const tinyAsrUrl = (process.env.TINYASR_API_URL || '').trim();
    const tinyAsrKey = (process.env.TINYASR_API_KEY || '').trim();
    const groqKey = (process.env.GROQ_API_KEY || '').trim();
    const openAiKey = (process.env.OPENAI_API_KEY || '').trim();

    if (!tinyAsrUrl && !groqKey && !openAiKey) {
      return null;
    }

    let audioBuffer: Buffer | null = null;
    if (audioUrl.startsWith('/uploads/')) {
      const uploadsRoot = path.resolve(process.cwd(), 'uploads');
      const resolvedPath = path.resolve(process.cwd(), audioUrl.replace(/^\/+/, ''));
      if (resolvedPath.startsWith(uploadsRoot) && fs.existsSync(resolvedPath)) {
        audioBuffer = fs.readFileSync(resolvedPath);
      }
    } else if (/^https:\/\//i.test(audioUrl)) {
      try {
        const res = await fetch(audioUrl, { signal: AbortSignal.timeout(15_000) });
        if (res.ok) audioBuffer = Buffer.from(await res.arrayBuffer());
      } catch {
        return null;
      }
    }

    if (!audioBuffer || audioBuffer.length === 0) return null;
    const cleanMime = (mimeType || 'audio/ogg').split(';')[0]!.trim();
    const ext = cleanMime.includes('mp4') || cleanMime.includes('m4a') ? 'm4a' : cleanMime.includes('mpeg') ? 'mp3' : 'ogg';

    const tryPost = async (url: string, apiKey: string, model?: string) => {
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(audioBuffer!)], { type: cleanMime }), `voice.${ext}`);
      if (model) form.append('model', model);
      const headers: Record<string, string> = {};
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { text?: string; transcript?: string };
      return (data.text || data.transcript || '').trim() || null;
    };

    if (tinyAsrUrl) {
      try {
        const text = await tryPost(tinyAsrUrl, tinyAsrKey, process.env.TINYASR_MODEL || undefined);
        if (text) return text;
      } catch (err: any) {
        this.logger.warn(`TinyASR transcription failed (${err?.message}); trying fallback STT.`);
      }
    }
    if (groqKey) {
      try {
        const text = await tryPost(
          'https://api.groq.com/openai/v1/audio/transcriptions',
          groqKey,
          'whisper-large-v3-turbo',
        );
        if (text) return text;
      } catch (err: any) {
        this.logger.warn(`Groq Whisper transcription failed (${err?.message}).`);
      }
    }
    if (openAiKey) {
      try {
        const text = await tryPost(
          'https://api.openai.com/v1/audio/transcriptions',
          openAiKey,
          'whisper-1',
        );
        if (text) return text;
      } catch (err: any) {
        this.logger.warn(`OpenAI Whisper transcription failed (${err?.message}).`);
      }
    }
    return null;
  }
}
