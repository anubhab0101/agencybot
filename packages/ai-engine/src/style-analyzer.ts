export type CustomerChatRegister =
  | 'BRO_CASUAL'
  | 'FRIENDLY_CASUAL'
  | 'FORMAL_RESPECTFUL';

export type CustomerChatLength = 'ULTRA_SHORT' | 'SHORT' | 'DETAILED';
export type CustomerEmojiStyle = 'NONE' | 'LIGHT' | 'EXPRESSIVE';

export interface CustomerStyleProfile {
  register: CustomerChatRegister;
  length: CustomerChatLength;
  emojiStyle: CustomerEmojiStyle;
  isUrgent: boolean;
  hasLowercaseCasual: boolean;
  avgWords: number;
  summaryInstruction: string;
}

const BRO_CASUAL_REGEX =
  /\b(bhai|bro|brdr|yaar|yar|dost|sanga|boss|dude|bhaia|bhaiya|bhau|dada|re|yr|bta|btao|bhej|dede|krde|karde|karo|dekh|sun|arey|arre|abe)\b/i;

const FORMAL_REGEX =
  /\b(sir|ma'am|madam|mam|ji|aap|aapka|aapki|please|kindly|regards|thank you|thanks for|would like|could you|request|inquiry|enquiry|quotation|official|appointment|apana|kuhantu)\b/i;

const URGENCY_REGEX =
  /\b(urgent|asap|jaldi|fast|immediately|abhi|turant|right now|today itself|aaj hi|quick|quickly)\b/i;

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

/**
 * Zero-latency analyzer that inspects the customer's recent WhatsApp/IG messages
 * and builds a crisp style-mirroring instruction so the AI talks like a real human
 * matching that exact customer's texting vibe.
 */
export function analyzeCustomerChatStyle(
  recentCustomerMessages: string[],
): CustomerStyleProfile {
  const cleaned = recentCustomerMessages
    .map((m) => (m || '').trim())
    .filter((m) => m.length > 0 && !m.startsWith('[Customer sent') && !m.startsWith('[Customer reacted'))
    .slice(-5);

  if (cleaned.length === 0) {
    return {
      register: 'FRIENDLY_CASUAL',
      length: 'SHORT',
      emojiStyle: 'NONE',
      isUrgent: false,
      hasLowercaseCasual: false,
      avgWords: 0,
      summaryInstruction:
        'Mirror the customer naturally: warm, concise, plain everyday WhatsApp text (1–2 short sentences). No robotic greetings.',
    };
  }

  const combined = cleaned.join(' ');
  const latest = cleaned[cleaned.length - 1] || '';

  const wordCounts = cleaned.map((m) => m.split(/\s+/).filter(Boolean).length);
  const avgWords =
    wordCounts.reduce((sum, count) => sum + count, 0) / wordCounts.length;
  const latestWords = latest.split(/\s+/).filter(Boolean).length;

  let length: CustomerChatLength = 'SHORT';
  if (latestWords <= 4 && avgWords <= 6) {
    length = 'ULTRA_SHORT';
  } else if (latestWords >= 16 || avgWords >= 15) {
    length = 'DETAILED';
  }

  const hasBro = BRO_CASUAL_REGEX.test(combined);
  const hasFormal = FORMAL_REGEX.test(combined);

  let register: CustomerChatRegister = 'FRIENDLY_CASUAL';
  if (hasBro && !hasFormal) {
    register = 'BRO_CASUAL';
  } else if (hasFormal && !hasBro) {
    register = 'FORMAL_RESPECTFUL';
  } else if (hasBro && BRO_CASUAL_REGEX.test(latest)) {
    register = 'BRO_CASUAL';
  } else if (hasFormal && FORMAL_REGEX.test(latest)) {
    register = 'FORMAL_RESPECTFUL';
  }

  const emojiMatches = combined.match(EMOJI_REGEX) || [];
  let emojiStyle: CustomerEmojiStyle = 'NONE';
  if (emojiMatches.length >= 3) {
    emojiStyle = 'EXPRESSIVE';
  } else if (emojiMatches.length >= 1) {
    emojiStyle = 'LIGHT';
  }

  const isUrgent = URGENCY_REGEX.test(latest) || URGENCY_REGEX.test(combined);
  const hasLowercaseCasual =
    cleaned.filter((m) => m.length >= 3 && m === m.toLowerCase()).length >=
    Math.ceil(cleaned.length / 2);

  const registerRule =
    register === 'BRO_CASUAL'
      ? 'Customer texts casually like a friend/brother. Mirror that relaxed, warm human vibe naturally (e.g. "Haan bhai", "Han sanga", "Sure bro") while staying respectful and helpful. Never sound stiff or corporate.'
      : register === 'FORMAL_RESPECTFUL'
        ? 'Customer is polite/formal. Reply warmly, respectfully, and professionally (e.g. "Ji bilkul", "Sure, glad to share") — crisp and clear, never slangy.'
        : 'Customer has a normal friendly WhatsApp vibe. Reply naturally like a helpful real staff member — conversational, relaxed, and direct.';

  const lengthRule =
    length === 'ULTRA_SHORT'
      ? 'Customer writes very short texts — keep your reply punchy and direct (1 short sentence, ~6–18 words). Get straight to the point.'
      : length === 'DETAILED'
        ? 'Customer writes detailed messages — give a clear, well-structured, genuinely helpful human answer (2–4 natural sentences).'
        : 'Keep it concise and conversational (1–2 natural sentences).';

  const emojiRule =
    emojiStyle === 'NONE'
      ? 'Customer is not using emojis — keep emojis minimal or none.'
      : emojiStyle === 'LIGHT'
        ? 'Customer uses light emojis — you may use at most 1 natural emoji if it fits.'
        : 'Customer is expressive with emojis — 1–2 natural emojis are welcome, never spam.';

  const urgencyRule = isUrgent
    ? 'Customer sounds urgent — skip small talk and give the exact answer / action immediately.'
    : '';

  const summaryInstruction = [
    `LIVE CUSTOMER STYLE PROFILE (Detected: ${register} | ${length} | EMOJI=${emojiStyle}${isUrgent ? ' | URGENT' : ''}):`,
    `- ${registerRule}`,
    `- ${lengthRule}`,
    `- ${emojiRule}`,
    urgencyRule ? `- ${urgencyRule}` : '',
    '- BANNED ROBOTIC OPENERS: Never start with "Certainly!", "I would be happy to assist you!", "Sure, let me help you with that!", "Please find attached...", "As an AI", or "Here is the information you requested:".',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    register,
    length,
    emojiStyle,
    isUrgent,
    hasLowercaseCasual,
    avgWords: Math.round(avgWords * 10) / 10,
    summaryInstruction,
  };
}
