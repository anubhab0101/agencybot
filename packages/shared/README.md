# @agencybot/shared

Shared TypeScript types, constants, and utilities for the AgencyBot platform.

## Contents

- **`types`**: Domain model definitions for Business, Channel, Message, Conversation, Knowledge Base, AI Agent, Tools, and Subscriptions.
- **`constants`**: Enums and constants for channels (WhatsApp, Instagram), auth modes (Baileys, Cloud API, Instagram OAuth), message direction/content types, LLM provider settings, plan limits, and error codes.
- **`utils`**: Zero-dependency utility functions:
  - Phone sanitization and E.164 normalization
  - Operating hours evaluation and timezone-aware date/time formatting
  - Data validation (email, slug, URL, UUID, required fields) and text sanitization

## Usage

```typescript
import {
  ChannelType,
  AuthMode,
  NormalizedMessage,
  isWithinOperatingHours,
  formatE164,
} from '@agencybot/shared';

// Format phone number
const phone = formatE164('15551234567'); // "+15551234567"

// Check business operating hours
const isOpen = isWithinOperatingHours(business.operatingHours);
```
