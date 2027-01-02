export type ModelRouteTier = 'FAST' | 'SMART';

export interface ModelRouteDecision {
  tier: ModelRouteTier;
  reason: string;
}

const SIMPLE_GREETING_REGEX =
  /^(hi+|hii+|hlo|hello+|hey+|heyy+|namaste|namaskar|salam|salaam|good\s*(morning|afternoon|evening|night)|gm|gn|ok+|okay+|k|kk|thanks|thank\s*you|thx|ty|bye|tata|haan+|han+|hm+|hmm+|yes|no|nahi|nehi|ji|bro|bhai|are|arre)[!.,?\s]*$/i;

const SIMPLE_MEDIA_REGEX =
  /^\s*(please\s+)?(bhai\s+|bro\s+|sir\s+)?(send\s+|bhejo\s+|dedo\s+|de\s*do\s+|dikhao\s+|show\s+)?(pdf|pfd|brochure|brocher|catalog|catalogue|catlog|image|iamge|imge|img|photo|pic|picture|price\s*list|rate\s*list)(\s+bhejo|\s+send|\s+please|\s+plz|\s+dedo|\s+de\s*do|\s+dikhao|\s+chahiye)?[!.,?\s]*$/i;

const COMPLEX_KEYWORD_REGEX =
  /\b(compare|difference|vs|explain|detail|details|custom|requirement|requirements|policy|policies|refund|cancel|cancellation|warranty|guarantee|terms|conditions|contract|agreement|discount|bulk|wholesale|quotation|quote|estimate|budget|gst|tax|invoice|billing|complaint|issue|problem|error|bug|broken|damaged|not\s+working|urgent|manager|owner|human|appointment|book|booking|schedule|reschedule|slot|available|availability|order|delivery|shipping|setup|integration|architecture|plan|recommend|suggest|suitable|eligible|apply|should\s+i|kyun|kyu|kaise|difference|antar|samjhao|batao\s+detail|pdf\s+me|document\s+me|faq|feature|features|roi|benefit)\b/i;

/**
 * Zero-latency local model router that keeps simple/short queries on a fast,
 * cost-effective model and upgrades complex, guardrail-sensitive, or tool-heavy
 * queries to the stronger reasoning model.
 */
export function classifyQueryComplexity(
  rawText: string,
  options?: { hasImage?: boolean; historyLength?: number },
): ModelRouteDecision {
  const text = (rawText || '').trim();
  const hasImage = Boolean(options?.hasImage);

  // Inbound image analysis needs deeper reasoning to verify product/business relevance.
  if (hasImage) {
    return { tier: 'SMART', reason: 'inbound image relevance analysis' };
  }

  if (!text || SIMPLE_GREETING_REGEX.test(text)) {
    return { tier: 'FAST', reason: 'greeting/acknowledgement' };
  }

  if (SIMPLE_MEDIA_REGEX.test(text)) {
    return { tier: 'FAST', reason: 'direct media request' };
  }

  const words = text.split(/\s+/).filter(Boolean);
  const questionMarks = (text.match(/\?/g) || []).length;

  if (questionMarks >= 2) {
    return { tier: 'SMART', reason: 'multiple questions' };
  }

  if (COMPLEX_KEYWORD_REGEX.test(text)) {
    return { tier: 'SMART', reason: 'complex/policy/tool intent keyword' };
  }

  if (words.length >= 14 || text.length >= 90) {
    return { tier: 'SMART', reason: 'long detailed query' };
  }

  if (words.length <= 6) {
    return { tier: 'FAST', reason: 'short routine query' };
  }

  return { tier: 'FAST', reason: 'standard conversational query' };
}
