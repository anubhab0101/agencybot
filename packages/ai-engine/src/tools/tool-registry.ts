import { ToolDefinition } from '../nemotron-client.js';

export const APPOINTMENT_BOOKING_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'appointment_booking',
    description:
      'Book a confirmed appointment or consultation for a customer. Use this after verifying date and time availability.',
    parameters: {
      type: 'object',
      properties: {
        customerName: {
          type: 'string',
          description: 'Full name of the customer booking the appointment',
        },
        customerPhone: {
          type: 'string',
          description: 'Phone number of the customer in E.164 or local format',
        },
        customerEmail: {
          type: 'string',
          description: 'Optional email address for appointment confirmation',
        },
        serviceName: {
          type: 'string',
          description: 'The specific service, consultation, or reason for the appointment',
        },
        startTime: {
          type: 'string',
          description: 'ISO-8601 formatted start date and time (e.g. 2026-11-20T14:00:00Z)',
        },
        endTime: {
          type: 'string',
          description: 'ISO-8601 formatted end date and time (e.g. 2026-11-20T15:00:00Z). If unspecified, defaults to 1 hour after start.',
        },
        notes: {
          type: 'string',
          description: 'Special requests, preferences, or additional details from the customer',
        },
      },
      required: ['customerName', 'serviceName', 'startTime'],
    },
  },
};

export const CHECK_AVAILABILITY_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'check_availability',
    description:
      'Check available slots or open hours for a specific date and service before booking.',
    parameters: {
      type: 'object',
      properties: {
        date: {
          type: 'string',
          description: 'The date to check in YYYY-MM-DD format (e.g. 2026-11-20)',
        },
        serviceName: {
          type: 'string',
          description: 'Optional service name or duration required',
        },
      },
      required: ['date'],
    },
  },
};

export const ORDER_PLACEMENT_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'order_placement',
    description:
      'Place a new customer order for products or services. Use when the customer confirms items and delivery info.',
    parameters: {
      type: 'object',
      properties: {
        customerName: {
          type: 'string',
          description: 'Name of the customer placing the order',
        },
        customerPhone: {
          type: 'string',
          description: 'Contact phone number for order updates and dispatch',
        },
        deliveryAddress: {
          type: 'string',
          description: 'Full delivery or shipping address',
        },
        items: {
          type: 'array',
          description: 'List of line items ordered',
          items: {
            type: 'object',
            properties: {
              productName: {
                type: 'string',
                description: 'Name of the item or product',
              },
              quantity: {
                type: 'number',
                description: 'Quantity ordered',
              },
              unitPrice: {
                type: 'number',
                description: 'Unit price of the item',
              },
            },
            required: ['productName', 'quantity', 'unitPrice'],
          },
        },
        notes: {
          type: 'string',
          description: 'Special delivery instructions or order notes',
        },
      },
      required: ['customerName', 'items'],
    },
  },
};

export const PRODUCT_LOOKUP_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'product_lookup',
    description:
      'Search product inventory, catalog items, pricing, or stock availability.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Product name, SKU, keyword, or category to look up',
        },
        category: {
          type: 'string',
          description: 'Optional category filter',
        },
      },
      required: ['query'],
    },
  },
};

export const PRICE_QUOTE_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'price_quote',
    description:
      'Generate a quotation using exact item names and authoritative prices from the business product catalog. Never invent, alter, or infer catalog prices; if an item has no active catalog price, explain that staff must confirm the price.',
    parameters: {
      type: 'object',
      properties: {
        customerName: {
          type: 'string',
          description: 'Name of recipient for quote',
        },
        customerPhone: {
          type: 'string',
          description: 'Phone number to send quote details to',
        },
        customerEmail: {
          type: 'string',
          description: 'Email address for formal PDF/email quote',
        },
        items: {
          type: 'array',
          description: 'Items or services included in quote',
          items: {
            type: 'object',
            properties: {
              description: {
                type: 'string',
                description: 'Exact active product name from the business catalog',
              },
              quantity: {
                type: 'number',
                description: 'Positive integer quantity',
              },
            },
            required: ['description', 'quantity'],
          },
        },
        validDays: {
          type: 'number',
          description: 'Number of days quote remains valid (default 30)',
        },
        notes: {
          type: 'string',
          description: 'Quote terms, discount notes, or inclusions',
        },
      },
      required: ['customerName', 'items'],
    },
  },
};

export const LEAD_CAPTURE_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'lead_capture',
    description:
      'Record a prospective customer inquiry as a qualified lead in the business CRM.',
    parameters: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Customer or prospect name',
        },
        phone: {
          type: 'string',
          description: 'Phone number of prospect',
        },
        email: {
          type: 'string',
          description: 'Email address of prospect',
        },
        company: {
          type: 'string',
          description: 'Company or business name if B2B inquiry',
        },
        interestTopic: {
          type: 'string',
          description: 'Topic, service, or product they are interested in',
        },
        estimatedBudget: {
          type: 'string',
          description: 'Budget range or potential deal size if mentioned',
        },
        notes: {
          type: 'string',
          description: 'Key requirements or notes from conversation',
        },
      },
      required: ['name'],
    },
  },
};

export const HUMAN_HANDOFF_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'human_handoff',
    description:
      'Transfer the conversation immediately to a human staff member or business owner, pausing automated AI replies.',
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description: 'Specific reason for handing off to human (e.g. customer request, complex complaint, refund, out of scope question)',
        },
        customerSentiment: {
          type: 'string',
          enum: ['POSITIVE', 'NEUTRAL', 'FRUSTRATED', 'ANGRY'],
          description: 'Current detected sentiment of customer',
        },
        issueSummary: {
          type: 'string',
          description: 'Short 1-2 sentence summary of the issue for the agent taking over',
        },
        urgency: {
          type: 'string',
          enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
          description: 'Priority level for notification',
        },
      },
      required: ['reason', 'issueSummary'],
    },
  },
};

export const SEND_MEDIA_ASSET_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'send_media_asset',
    description:
      'Send a pre-approved PDF brochure, price list, catalog, or product image from the business media catalog to the customer on WhatsApp. Only use titles that appear in the business available media catalog.',
    parameters: {
      type: 'object',
      properties: {
        assetTitle: {
          type: 'string',
          description: 'Exact title or keyword of the PDF or image in the business media catalog (e.g. "Price List PDF", "Company Brochure").',
        },
        caption: {
          type: 'string',
          description: 'Optional short friendly caption to accompany the PDF or image.',
        },
      },
      required: ['assetTitle'],
    },
  },
};

export const RESCHEDULE_APPOINTMENT_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'reschedule_appointment',
    description:
      'Reschedule an existing confirmed/pending appointment to a new date and time.',
    parameters: {
      type: 'object',
      properties: {
        appointmentId: {
          type: 'string',
          description: 'Optional appointment ID or short Ref ID. If omitted, reschedules the customer latest active appointment.',
        },
        newStartTime: {
          type: 'string',
          description: 'ISO-8601 formatted new start date and time (e.g. 2027-01-03T11:00:00+05:30).',
        },
        newEndTime: {
          type: 'string',
          description: 'Optional ISO-8601 formatted new end date and time. Defaults to 1 hour after start.',
        },
        reason: {
          type: 'string',
          description: 'Optional reason for rescheduling.',
        },
      },
      required: ['newStartTime'],
    },
  },
};

export const CANCEL_APPOINTMENT_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'cancel_appointment',
    description:
      'Cancel an existing confirmed/pending appointment for this customer.',
    parameters: {
      type: 'object',
      properties: {
        appointmentId: {
          type: 'string',
          description: 'Optional appointment ID or short Ref ID. If omitted, cancels the customer latest active appointment.',
        },
        reason: {
          type: 'string',
          description: 'Optional cancellation reason.',
        },
      },
    },
  },
};

export const GENERATE_UPI_PAYMENT_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'generate_upi_payment',
    description:
      'Generate a dynamic UPI payment QR code and tappable payment link using the business saved UPI ID for a specific agreed amount.',
    parameters: {
      type: 'object',
      properties: {
        amount: {
          type: 'number',
          description: 'Exact payment amount in INR (positive number).',
        },
        note: {
          type: 'string',
          description: 'Short payment description/reference (e.g. "Order payment" or "Booking advance").',
        },
      },
      required: ['amount'],
    },
  },
};

export const ALL_TOOLS: ToolDefinition[] = [
  APPOINTMENT_BOOKING_TOOL,
  RESCHEDULE_APPOINTMENT_TOOL,
  CANCEL_APPOINTMENT_TOOL,
  CHECK_AVAILABILITY_TOOL,
  ORDER_PLACEMENT_TOOL,
  PRODUCT_LOOKUP_TOOL,
  PRICE_QUOTE_TOOL,
  GENERATE_UPI_PAYMENT_TOOL,
  LEAD_CAPTURE_TOOL,
  SEND_MEDIA_ASSET_TOOL,
  HUMAN_HANDOFF_TOOL,
];
