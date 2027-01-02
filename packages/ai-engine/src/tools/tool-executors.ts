export interface ToolExecutionContext {
  businessId: string;
  conversationId?: string;
  contactId?: string;
  db: any; // PrismaClient or compatible interface
  realtimeEmitter?: (event: string, payload: unknown) => Promise<void> | void;
  metadata?: Record<string, unknown>;
}

export interface ToolExecutionResult {
  toolName: string;
  success: boolean;
  data?: unknown;
  message: string;
  handoffTriggered?: boolean;
}

const MAX_ORDER_ITEMS = 50;
const MAX_ITEM_QUANTITY = 1000;
const MAX_APPOINTMENT_DURATION_MS = 24 * 60 * 60 * 1000;

export class ToolExecutor {
  /**
   * Dispatches and executes a tool call by name with parsed arguments
   */
  async execute(
    toolName: string,
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    try {
      switch (toolName) {
        case 'appointment_booking':
          return await this.executeAppointmentBooking(args, context);
        case 'reschedule_appointment':
          return await this.executeRescheduleAppointment(args, context);
        case 'cancel_appointment':
          return await this.executeCancelAppointment(args, context);
        case 'check_availability':
          return await this.executeCheckAvailability(args, context);
        case 'order_placement':
          return await this.executeOrderPlacement(args, context);
        case 'product_lookup':
          return await this.executeProductLookup(args, context);
        case 'price_quote':
          return await this.executePriceQuote(args, context);
        case 'generate_upi_payment':
          return await this.executeGenerateUpiPayment(args, context);
        case 'lead_capture':
          return await this.executeLeadCapture(args, context);
        case 'send_media_asset':
          return await this.executeSendMediaAsset(args, context);
        case 'human_handoff':
          return await this.executeHumanHandoff(args, context);
        default:
          return {
            toolName,
            success: false,
            message: `Unknown tool name: "${toolName}". Available tools: appointment_booking, reschedule_appointment, cancel_appointment, check_availability, order_placement, product_lookup, price_quote, generate_upi_payment, lead_capture, send_media_asset, human_handoff.`,
          };
      }
    } catch (error) {
      const errorCode = (error as { code?: unknown })?.code;
      console.error(`[ToolExecutor] ${toolName} failed (${typeof errorCode === 'string' ? errorCode : 'internal'}).`);
      return {
        toolName,
        success: false,
        message: `The ${toolName} request could not be completed right now. Please try again or contact support.`,
      };
    }
  }

  /**
   * 1. Book an Appointment
   */
  private async executeAppointmentBooking(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const customerName = typeof args.customerName === 'string' ? args.customerName.trim() : '';
    const serviceName = typeof args.serviceName === 'string' ? args.serviceName.trim() : '';
    const customerPhone = typeof args.customerPhone === 'string' ? args.customerPhone.trim() : null;
    const customerEmail = typeof args.customerEmail === 'string' ? args.customerEmail.trim() : null;
    const notes = typeof args.notes === 'string' ? args.notes.trim() : null;
    const { startTime, endTime } = args;

    if (!customerName || !serviceName) {
      return {
        toolName: 'appointment_booking',
        success: false,
        message: 'Both customerName and serviceName are required to book an appointment.',
      };
    }

    const startDate = new Date(startTime);
    const endDate = endTime
      ? new Date(endTime)
      : new Date(startDate.getTime() + 60 * 60 * 1000);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return {
        toolName: 'appointment_booking',
        success: false,
        message: 'Invalid start or end time format. Please provide valid ISO dates.',
      };
    }

    if (endDate <= startDate || endDate.getTime() - startDate.getTime() > MAX_APPOINTMENT_DURATION_MS) {
      return {
        toolName: 'appointment_booking',
        success: false,
        message: 'End time must be after start time and within 24 hours.',
      };
    }

    if (
      !context.db?.appointment?.create ||
      !context.db?.appointment?.findMany ||
      typeof context.db?.$transaction !== 'function'
    ) {
      return {
        toolName: 'appointment_booking',
        success: false,
        message: 'Atomic appointment storage is unavailable; no appointment was booked.',
      };
    }

    // Lock the tenant row so concurrent booking attempts for one business serialize.
    const bookingResult = await context.db.$transaction(async (transaction: any) => {
      await transaction.$queryRawUnsafe(
        'SELECT id FROM Business WHERE id = ? FOR UPDATE',
        context.businessId,
      );

      const oneHourBeforeStart = new Date(startDate.getTime() - 60 * 60 * 1000);
      const existingBookings = await transaction.appointment.findMany({
        where: {
          businessId: context.businessId,
          status: { in: ['CONFIRMED', 'PENDING'] },
          OR: [
            { startTime: { lt: endDate }, endTime: { gt: startDate } },
            { startTime: { gte: oneHourBeforeStart, lt: endDate }, endTime: null },
          ],
        },
        select: { startTime: true, endTime: true },
      });

      const conflict = existingBookings.some((booking: any) => {
        if (!booking.startTime) return false;
        const bookedStart = new Date(booking.startTime).getTime();
        const bookedEnd = booking.endTime
          ? new Date(booking.endTime).getTime()
          : bookedStart + 60 * 60 * 1000;
        return bookedStart < endDate.getTime() && bookedEnd > startDate.getTime();
      });

      if (conflict) return { conflict: true as const };

      const appointment = await transaction.appointment.create({
        data: {
          businessId: context.businessId,
          contactId: context.contactId || null,
          conversationId: context.conversationId || null,
          customerName,
          customerPhone,
          customerEmail,
          service: serviceName,
          serviceName,
          appointmentDate: startDate,
          startTime: startDate,
          endTime: endDate,
          status: 'CONFIRMED',
          notes,
        },
      });
      return { conflict: false as const, appointment };
    });

    if (bookingResult.conflict) {
      return {
        toolName: 'appointment_booking',
        success: false,
        message: `The requested time slot (${startDate.toISOString()} - ${endDate.toISOString()}) conflicts with an existing appointment. Please check availability and choose another slot.`,
      };
    }
    const appointmentRecord = bookingResult.appointment;

    if (context.realtimeEmitter) {
      context.realtimeEmitter('appointment:created', {
        appointment: appointmentRecord,
        businessId: context.businessId,
      });
    }

    return {
      toolName: 'appointment_booking',
      success: true,
      data: appointmentRecord,
      message: `Appointment successfully booked for ${customerName} for "${serviceName}" on ${startDate.toISOString()}. Appointment ID: ${appointmentRecord.id}.`,
    };
  }

  /**
   * 2. Check Calendar & Slot Availability
   */
  private async executeCheckAvailability(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const rawDate = typeof args.date === 'string' ? args.date.trim() : '';
    const serviceName = typeof args.serviceName === 'string' ? args.serviceName.trim() : '';
    const dateMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const targetDate = dateMatch ? new Date(`${rawDate}T00:00:00.000Z`) : new Date(rawDate);

    if (!rawDate || isNaN(targetDate.getTime())) {
      return {
        toolName: 'check_availability',
        success: false,
        message: 'Invalid date provided. Please use YYYY-MM-DD.',
      };
    }

    const startOfDay = new Date(targetDate);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    if (!context.db?.appointment?.findMany) {
      return {
        toolName: 'check_availability',
        success: false,
        message: 'Appointment calendar storage is unavailable.',
      };
    }

    const existingBookings: any[] = await context.db.appointment.findMany({
      where: {
        businessId: context.businessId,
        status: { in: ['CONFIRMED', 'PENDING'] },
        startTime: { lte: endOfDay },
        OR: [
          { endTime: { gte: startOfDay } },
          { endTime: null, startTime: { gte: startOfDay } },
        ],
      },
      select: { startTime: true, endTime: true, serviceName: true },
    });

    // Default business hours slots: 09:00 to 17:00 UTC (1-hour blocks)
    const standardSlotHours = [9, 10, 11, 12, 14, 15, 16, 17];

    const bookingIntervals = existingBookings
      .filter((b) => b.startTime)
      .map((b) => {
        const bStart = new Date(b.startTime).getTime();
        const bEnd = b.endTime
          ? new Date(b.endTime).getTime()
          : bStart + 60 * 60 * 1000;
        return { start: bStart, end: bEnd };
      });

    const availableSlots = standardSlotHours
      .filter((hour) => {
        const slotStart = new Date(startOfDay);
        slotStart.setUTCHours(hour, 0, 0, 0);
        const slotEnd = new Date(slotStart.getTime() + 60 * 60 * 1000);
        const sStart = slotStart.getTime();
        const sEnd = slotEnd.getTime();
        return !bookingIntervals.some((b) => b.start < sEnd && b.end > sStart);
      })
      .map((hour) => `${hour.toString().padStart(2, '0')}:00`);

    const normalizedDate = startOfDay.toISOString().slice(0, 10);

    return {
      toolName: 'check_availability',
      success: true,
      data: {
        date: normalizedDate,
        serviceName: serviceName || 'General Appointment',
        availableSlots,
        totalBooked: existingBookings.length,
      },
      message:
        availableSlots.length > 0
          ? `Available slots on ${normalizedDate}: ${availableSlots.join(', ')}.`
          : `No open slots available on ${normalizedDate}. Please consider another date.`,
    };
  }

  /**
   * 3. Place Customer Order
   */
  private async executeOrderPlacement(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const customerName = typeof args.customerName === 'string' ? args.customerName.trim() : '';
    const customerPhone = typeof args.customerPhone === 'string' ? args.customerPhone.trim() : null;
    const deliveryAddress = typeof args.deliveryAddress === 'string' ? args.deliveryAddress.trim() : null;
    const notes = typeof args.notes === 'string' ? args.notes.trim() : null;
    const { items } = args;

    if (!customerName) {
      return {
        toolName: 'order_placement',
        success: false,
        message: 'customerName is required to place an order.',
      };
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return {
        toolName: 'order_placement',
        success: false,
        message: 'At least one order item is required.',
      };
    }

    if (items.length > MAX_ORDER_ITEMS) {
      return {
        toolName: 'order_placement',
        success: false,
        message: `Orders may contain at most ${MAX_ORDER_ITEMS} items.`,
      };
    }

    if (
      !context.db?.order?.create ||
      !context.db?.product?.findMany ||
      !context.db?.product?.updateMany ||
      typeof context.db?.$transaction !== 'function'
    ) {
      return {
        toolName: 'order_placement',
        success: false,
        message: 'Atomic order and inventory storage is unavailable; no order was created.',
      };
    }

    for (const item of items) {
      const qty = Number(item?.quantity);
      if (
        typeof item?.productName !== 'string' ||
        !item.productName.trim() ||
        !Number.isInteger(qty) ||
        qty < 1 ||
        qty > MAX_ITEM_QUANTITY
      ) {
        return {
          toolName: 'order_placement',
          success: false,
          message: 'Order items must include a valid productName and an integer quantity between 1 and 1000.',
        };
      }
      if (item.unitPrice !== undefined && (!Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0)) {
        return {
          toolName: 'order_placement',
          success: false,
          message: 'Order item unitPrice, if provided, must be a non-negative number.',
        };
      }
    }

    const productNames = [...new Set(items.map((item: any) => item.productName.trim()))];

    const runOrderTransaction = async (tx: any) => {
      const products = await tx.product.findMany({
        where: { businessId: context.businessId, isActive: true, name: { in: productNames } },
      });
      const productsByName = new Map<string, any>(
        products.map((product: any) => [String(product.name).toLowerCase(), product])
      );

      // Aggregate requested quantity per product to validate stock accurately
      const requiredQtyByProductId = new Map<string, number>();
      const resolvedItems: Array<{
        productId: string;
        productName: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
      }> = [];

      for (const item of items) {
        const product = productsByName.get(item.productName.trim().toLowerCase());
        if (!product) {
          return { error: `Product "${item.productName.trim()}" is unavailable.` };
        }
        const quantity = Number(item.quantity);
        const unitPrice = Number(product.price);
        const nextRequired = (requiredQtyByProductId.get(product.id) || 0) + quantity;
        if (product.stock < nextRequired) {
          return { error: `Insufficient stock for "${product.name}".` };
        }
        requiredQtyByProductId.set(product.id, nextRequired);
        resolvedItems.push({
          productId: product.id,
          productName: product.name,
          quantity,
          unitPrice,
          subtotal: quantity * unitPrice,
        });
      }

      // Atomically decrement stock with a stock >= quantity guard
      if (tx.product.updateMany) {
        for (const [productId, requiredQty] of requiredQtyByProductId.entries()) {
          const updated = await tx.product.updateMany({
            where: {
              id: productId,
              businessId: context.businessId,
              isActive: true,
              stock: { gte: requiredQty },
            },
            data: { stock: { decrement: requiredQty } },
          });
          if (!updated || updated.count !== 1) {
            throw new Error('INSUFFICIENT_STOCK_CONCURRENT');
          }
        }
      }

      const totalAmount = resolvedItems.reduce((sum, item) => sum + item.subtotal, 0);

      const orderRecord = await tx.order.create({
        data: {
          businessId: context.businessId,
          contactId: context.contactId || null,
          conversationId: context.conversationId || null,
          customerName,
          customerPhone,
          totalAmount,
          currency: 'USD',
          status: 'PENDING',
          paymentStatus: 'UNPAID',
          deliveryAddress,
          notes,
          items: {
            create: resolvedItems.map((item) => ({
              productId: item.productId,
              productName: item.productName,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              subtotal: item.subtotal,
            })),
          },
        },
        include: { items: true },
      });

      return { orderRecord, totalAmount, resolvedItems };
    };

    let txResult: any;
    try {
      txResult = await context.db.$transaction((tx: any) => runOrderTransaction(tx));
    } catch (err) {
      if ((err as Error).message === 'INSUFFICIENT_STOCK_CONCURRENT') {
        return {
          toolName: 'order_placement',
          success: false,
          message: 'One or more products no longer have enough stock to fulfill this order.',
        };
      }
      throw err;
    }

    if (txResult.error) {
      return {
        toolName: 'order_placement',
        success: false,
        message: txResult.error,
      };
    }

    const { orderRecord, totalAmount, resolvedItems } = txResult;

    if (context.realtimeEmitter) {
      context.realtimeEmitter('order:created', {
        order: orderRecord,
        businessId: context.businessId,
      });
    }

    return {
      toolName: 'order_placement',
      success: true,
      data: orderRecord,
      message: `Order #${orderRecord.id} confirmed for ${customerName}. Total: $${totalAmount.toFixed(
        2
      )}. Items: ${resolvedItems.map((i: any) => `${i.quantity}x ${i.productName}`).join(', ')}.`,
    };
  }

  /**
   * 4. Lookup Products / Inventory
   */
  private async executeProductLookup(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const category = typeof args.category === 'string' ? args.category.trim() : '';

    let products: any[] = [];

    if (context.db?.product?.findMany) {
      const whereClause: any = {
        businessId: context.businessId,
        isActive: true,
      };

      if (category) {
        whereClause.category = category;
      }

      if (query) {
        whereClause.OR = [
          { name: { contains: query } },
          { description: { contains: query } },
          { sku: { contains: query } },
        ];
      }

      products = await context.db.product.findMany({
        where: whereClause,
        take: 10,
      });
    }

    // If no direct DB products found, query knowledge base entries
    if (products.length === 0 && query && context.db?.knowledgeEntry?.findMany) {
      const entries = await context.db.knowledgeEntry.findMany({
        where: {
          businessId: context.businessId,
          isActive: true,
          OR: [
            { title: { contains: query } },
            { content: { contains: query } },
          ],
        },
        take: 5,
      });

      if (entries.length > 0) {
        return {
          toolName: 'product_lookup',
          success: true,
          data: entries,
          message: `Found relevant catalog information:\n${entries
            .map((e: any) => `• ${e.title}: ${String(e.content || '').slice(0, 160)}...`)
            .join('\n')}`,
        };
      }
    }

    if (products.length === 0) {
      return {
        toolName: 'product_lookup',
        success: true,
        data: [],
        message: query
          ? `No products matching "${query}" were found in current inventory.`
          : 'No active products were found in current inventory.',
      };
    }

    const formatted = products
      .map(
        (p) =>
          `• ${p.name} ($${Number(p.price).toFixed(2)}) - ${p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}${
            p.description ? `: ${p.description}` : ''
          }`
      )
      .join('\n');

    return {
      toolName: 'product_lookup',
      success: true,
      data: products,
      message: `Product lookup results:\n${formatted}`,
    };
  }

  /**
   * 5. Generate Price Quote using the business catalog as its price source.
   */
  private async executePriceQuote(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const customerName = typeof args.customerName === 'string' ? args.customerName.trim() : '';
    const customerPhone = typeof args.customerPhone === 'string' ? args.customerPhone.trim() : null;
    const customerEmail = typeof args.customerEmail === 'string' ? args.customerEmail.trim() : null;
    const notes = typeof args.notes === 'string' ? args.notes.trim() : null;
    const validDaysRaw = Number(args.validDays ?? 30);
    const validDays = Number.isFinite(validDaysRaw)
      ? Math.max(1, Math.min(365, Math.floor(validDaysRaw)))
      : 30;
    const { items } = args;

    if (!customerName) {
      return {
        toolName: 'price_quote',
        success: false,
        message: 'customerName is required to generate a price quote.',
      };
    }

    if (!items || !Array.isArray(items) || items.length === 0 || items.length > MAX_ORDER_ITEMS) {
      return {
        toolName: 'price_quote',
        success: false,
        message: `Items array must contain between 1 and ${MAX_ORDER_ITEMS} items.`,
      };
    }

    if (!context.db?.quote?.create || !context.db?.product?.findMany) {
      return {
        toolName: 'price_quote',
        success: false,
        message: 'Quote or catalog storage is unavailable; no quote was created.',
      };
    }

    const requestedItems: Array<{ description: string; quantity: number }> = [];
    for (const item of items) {
      const description = typeof item?.description === 'string' ? item.description.trim() : '';
      const quantity = Number(item?.quantity ?? 1);
      if (
        !description ||
        description.length > 200 ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > MAX_ITEM_QUANTITY
      ) {
        return {
          toolName: 'price_quote',
          success: false,
          message: 'Each quote item requires an exact catalog item name and an integer quantity between 1 and 1000.',
        };
      }
      requestedItems.push({ description, quantity });
    }

    const catalog = await context.db.product.findMany({
      where: {
        businessId: context.businessId,
        isActive: true,
        name: { in: [...new Set(requestedItems.map((item) => item.description))] },
      },
      select: { id: true, name: true, price: true },
    });
    const catalogByName = new Map<string, any>(
      catalog.map((product: any) => [String(product.name).trim().toLowerCase(), product]),
    );

    const normalizedItems: Array<{
      description: string;
      quantity: number;
      unitPrice: number;
      subtotal: number;
    }> = [];
    const maxPersistableAmount = 99_999_999.99;

    for (const item of requestedItems) {
      const product = catalogByName.get(item.description.toLowerCase());
      if (!product) {
        return {
          toolName: 'price_quote',
          success: false,
          message: `No active catalog price is available for "${item.description}". A staff member must confirm pricing before a quote can be created.`,
        };
      }

      const unitPrice = Number(product.price);
      const subtotal = item.quantity * unitPrice;
      if (
        !Number.isFinite(unitPrice) ||
        unitPrice < 0 ||
        !Number.isFinite(subtotal) ||
        subtotal > maxPersistableAmount
      ) {
        return {
          toolName: 'price_quote',
          success: false,
          message: 'A catalog price is outside the supported quote range.',
        };
      }
      normalizedItems.push({
        description: product.name,
        quantity: item.quantity,
        unitPrice,
        subtotal,
      });
    }

    const totalAmount = normalizedItems.reduce((sum, item) => sum + item.subtotal, 0);
    if (!Number.isFinite(totalAmount) || totalAmount > maxPersistableAmount) {
      return {
        toolName: 'price_quote',
        success: false,
        message: 'The requested quote exceeds the supported amount.',
      };
    }
    const validUntil = new Date(Date.now() + validDays * 24 * 60 * 60 * 1000);

    const quoteRecord = await context.db.quote.create({
      data: {
        businessId: context.businessId,
        contactId: context.contactId || null,
        conversationId: context.conversationId || null,
        customerName,
        customerPhone,
        customerEmail,
        totalAmount,
        currency: 'USD',
        status: 'DRAFT',
        validUntil,
        notes,
        items: {
          create: normalizedItems,
        },
      },
      include: { items: true },
    });

    if (context.realtimeEmitter) {
      context.realtimeEmitter('quote:created', {
        quote: quoteRecord,
        businessId: context.businessId,
      });
    }

    return {
      toolName: 'price_quote',
      success: true,
      data: quoteRecord,
      message: `Price quotation #${quoteRecord.id} generated for ${customerName}. Total: $${totalAmount.toFixed(
        2
      )}. Valid until ${validUntil.toISOString().slice(0, 10)}.`,
    };
  }

  /**
   * 6. Capture CRM Lead
   */
  private async executeLeadCapture(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    const phone = typeof args.phone === 'string' ? args.phone.trim() : null;
    const email = typeof args.email === 'string' ? args.email.trim() : null;
    const company = typeof args.company === 'string' ? args.company.trim() : null;
    const interestTopic = typeof args.interestTopic === 'string' ? args.interestTopic.trim() : null;
    const estimatedBudget = typeof args.estimatedBudget === 'string' ? args.estimatedBudget.trim() : null;
    const notes = typeof args.notes === 'string' ? args.notes.trim() : null;

    if (!name) {
      return {
        toolName: 'lead_capture',
        success: false,
        message: 'Lead name is required.',
      };
    }

    if (!context.db?.lead?.create) {
      return {
        toolName: 'lead_capture',
        success: false,
        message: 'Lead storage is unavailable; no lead was recorded.',
      };
    }

    const leadRecord = await context.db.lead.create({
      data: {
        businessId: context.businessId,
        contactId: context.contactId || null,
        conversationId: context.conversationId || null,
        name,
        phone,
        email,
        company,
        interest: interestTopic,
        status: 'NEW',
        score: 50,
        source: 'CHAT',
        notes: [
          interestTopic ? `Interest: ${interestTopic}` : null,
          estimatedBudget ? `Budget: ${estimatedBudget}` : null,
          notes ? `Notes: ${notes}` : null,
        ]
          .filter(Boolean)
          .join('\n') || null,
      },
    });

    if (context.realtimeEmitter) {
      context.realtimeEmitter('lead:captured', {
        lead: leadRecord,
        businessId: context.businessId,
      });
    }

    return {
      toolName: 'lead_capture',
      success: true,
      data: leadRecord,
      message: `Lead successfully recorded for ${name} (${phone || email || 'No contact provided'}). Sales team notified.`,
    };
  }

  /**
   * 7. Human Handoff / Takeover
   */
  private async executeHumanHandoff(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const reason = typeof args.reason === 'string' ? args.reason.trim() : 'Customer requested human assistance';
    const customerSentiment = typeof args.customerSentiment === 'string' ? args.customerSentiment.trim() : 'NEUTRAL';
    const issueSummary = typeof args.issueSummary === 'string' ? args.issueSummary.trim() : '';
    const urgency = typeof args.urgency === 'string' ? args.urgency.trim() : 'HIGH';

    if (context.conversationId && context.db?.conversation) {
      let existingMetadata: Record<string, unknown> = {};
      if (context.db.conversation.findFirst) {
        const existing = await context.db.conversation.findFirst({
          where: { id: context.conversationId, businessId: context.businessId },
          select: { metadata: true },
        });
        if (existing?.metadata && typeof existing.metadata === 'object' && !Array.isArray(existing.metadata)) {
          existingMetadata = existing.metadata as Record<string, unknown>;
        }
      }

      const mergedMetadata = {
        ...existingMetadata,
        handoffReason: reason,
        customerSentiment,
        issueSummary,
        urgency,
        handoffAt: new Date().toISOString(),
      };

      if (context.db.conversation.updateMany) {
        await context.db.conversation.updateMany({
          where: { id: context.conversationId, businessId: context.businessId },
          data: {
            humanTakeover: true,
            humanTakeoverAt: new Date(),
            status: 'TAKEN_OVER',
            metadata: mergedMetadata,
          },
        });
      } else if (context.db.conversation.update) {
        await context.db.conversation.update({
          where: { id: context.conversationId },
          data: {
            humanTakeover: true,
            humanTakeoverAt: new Date(),
            status: 'TAKEN_OVER',
            metadata: mergedMetadata,
          },
        });
      }
    }

    if (context.realtimeEmitter) {
      context.realtimeEmitter('conversation:handoff', {
        conversationId: context.conversationId,
        businessId: context.businessId,
        urgency,
        reason,
        issueSummary,
      });
    }

    return {
      toolName: 'human_handoff',
      success: true,
      handoffTriggered: true,
      data: {
        reason,
        urgency,
        issueSummary,
        status: 'TAKEN_OVER',
      },
      message:
        'A human agent or manager has been notified and will take over this conversation shortly. Automated AI replies are now paused.',
    };
  }

  /**
   * 8. Send a pre-approved PDF or Image from business.settings.mediaCatalog
   */
  private async executeSendMediaAsset(
    args: Record<string, any>,
    context: ToolExecutionContext,
  ): Promise<ToolExecutionResult> {
    const requestedTitle =
      typeof args.assetTitle === 'string' ? args.assetTitle.trim() : '';
    const caption =
      typeof args.caption === 'string' ? args.caption.trim() : undefined;

    if (!requestedTitle) {
      return {
        toolName: 'send_media_asset',
        success: false,
        message: 'assetTitle is required to look up the PDF or image.',
      };
    }

    if (!context.db?.business?.findUnique) {
      return {
        toolName: 'send_media_asset',
        success: false,
        message: 'Business media catalog storage is unavailable.',
      };
    }

    const business = await context.db.business.findUnique({
      where: { id: context.businessId },
      select: { settings: true },
    });
    const settings = (business?.settings as Record<string, any>) || {};
    const catalog = Array.isArray(settings.mediaCatalog)
      ? settings.mediaCatalog
      : [];

    if (catalog.length === 0) {
      return {
        toolName: 'send_media_asset',
        success: false,
        message: 'No PDFs or images are configured in the business media catalog yet.',
      };
    }

    const q = requestedTitle.toLowerCase();
    const validCatalog = catalog.filter(
      (item: any) =>
        item &&
        typeof item.title === 'string' &&
        typeof item.url === 'string' &&
        /^https:\/\//i.test(item.url.trim()),
    );

    if (validCatalog.length === 0) {
      return {
        toolName: 'send_media_asset',
        success: false,
        message: 'No valid HTTPS PDFs or images are configured in the business media catalog.',
      };
    }

    const pdfItems = validCatalog.filter(
      (item: any) => String(item.type || '').toUpperCase() !== 'IMAGE',
    );
    const imageItems = validCatalog.filter(
      (item: any) => String(item.type || '').toUpperCase() === 'IMAGE',
    );

    const wantsImage = /\b(image|images|iamge|imge|imgae|img|imgs|photo|photos|phto|pic|pics|picture|snapshot|sample|design|gallery|photoes|tasveer)\b/i.test(q);
    const wantsPdf = /\b(pdf|pfd|brochure|brocher|broucher|catalog|catalogue|catlog|catlogue|price\s*list|rate\s*list|menu|deck|doc|document|details|info|profile)\b/i.test(q);
    const queryTokens = q.split(/[^a-z0-9]+/i).filter((t) => t.length >= 2);

    // Strictly honor explicit media type requests so IMAGE never returns PDF or vice versa.
    const typeFilteredCatalog =
      wantsImage && !wantsPdf
        ? imageItems
        : wantsPdf && !wantsImage
          ? pdfItems
          : validCatalog;

    let matches: any[] = [];
    // 1. Exact title match
    const exact = typeFilteredCatalog.find(
      (item: any) => item.title.trim().toLowerCase() === q,
    );
    if (exact) {
      matches = [exact];
    } else {
      // 2. Substring / token overlap ranking (returns up to 2 best matches)
      matches = typeFilteredCatalog
        .map((item: any) => {
          const titleLower = item.title.trim().toLowerCase();
          let score = 0;
          if (titleLower.includes(q) || q.includes(titleLower)) score += 10;
          for (const token of queryTokens) {
            if (titleLower.includes(token)) score += 2;
          }
          return { item, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
        .map((entry) => entry.item);
    }

    // 3. Smart type fallback: if customer just said "pdf" or "photo", send up to 2 of that type automatically.
    if (matches.length === 0 && wantsImage && !wantsPdf && imageItems.length > 0) {
      matches = imageItems.slice(0, 2);
    } else if (matches.length === 0 && wantsPdf && !wantsImage && pdfItems.length > 0) {
      matches = pdfItems.slice(0, 2);
    } else if (matches.length === 0 && typeFilteredCatalog.length > 0 && typeFilteredCatalog.length <= 2) {
      matches = typeFilteredCatalog.slice(0, 2);
    }

    if (matches.length === 0) {
      return {
        toolName: 'send_media_asset',
        success: false,
        message: `No matching pre-approved HTTPS PDF/image found for "${requestedTitle}". Available items: ${validCatalog
          .map((item: any) => item?.title)
          .filter(Boolean)
          .join(', ')}.`,
      };
    }

    const preparedAssets = matches.slice(0, 2).map((match: any) => {
      const assetType: 'PDF' | 'IMAGE' =
        String(match.type || '').toUpperCase() === 'IMAGE' ? 'IMAGE' : 'PDF';
      const url = match.url.trim();
      const title = String(match.title || requestedTitle).trim();
      const fileName =
        typeof match.fileName === 'string' && match.fileName.trim()
          ? match.fileName.trim()
          : `${title.replace(/[^a-zA-Z0-9._-]+/g, '_')}.${assetType === 'PDF' ? 'pdf' : 'jpg'}`;
      const mimeType = assetType === 'PDF' ? 'application/pdf' : 'image/jpeg';
      // Only attach a caption if it is genuinely different from the file/title name.
      const cleanCaption =
        caption && caption.toLowerCase() !== title.toLowerCase() ? caption : undefined;
      return {
        type: assetType,
        title,
        url,
        fileName,
        mimeType,
        caption: cleanCaption,
      };
    });

      return {
        toolName: 'send_media_asset',
        success: true,
        data: {
          assets: preparedAssets,
          ...preparedAssets[0],
        },
      message: `Prepared ${preparedAssets.length} file(s). The system will send them silently without captions or announcement text.`,
    };
  }

  /**
   * 9. Reschedule an existing appointment
   */
  private async executeRescheduleAppointment(
    args: Record<string, any>,
    context: ToolExecutionContext,
  ): Promise<ToolExecutionResult> {
    const rawId = typeof args.appointmentId === 'string' ? args.appointmentId.trim().replace(/^#/, '') : '';
    const newStart = new Date(args.newStartTime);
    const newEnd = args.newEndTime
      ? new Date(args.newEndTime)
      : new Date(newStart.getTime() + 60 * 60 * 1000);
    const reason = typeof args.reason === 'string' ? args.reason.trim() : '';

    if (isNaN(newStart.getTime()) || isNaN(newEnd.getTime()) || newEnd <= newStart) {
      return {
        toolName: 'reschedule_appointment',
        success: false,
        message: 'Please provide a valid future date and time to reschedule.',
      };
    }

    const candidates: any[] = await context.db.appointment.findMany({
      where: {
        businessId: context.businessId,
        status: { in: ['CONFIRMED', 'PENDING'] },
        ...(context.contactId && !rawId ? { contactId: context.contactId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    const target = rawId
      ? candidates.find(
          (a) =>
            a.id === rawId ||
            a.id.toUpperCase().startsWith(rawId.toUpperCase()) ||
            a.id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().startsWith(rawId.toUpperCase()),
        )
      : candidates[0];

    if (!target) {
      return {
        toolName: 'reschedule_appointment',
        success: false,
        message: 'No active appointment found to reschedule.',
      };
    }

    const updated = await context.db.appointment.update({
      where: { id: target.id },
      data: {
        appointmentDate: newStart,
        startTime: newStart,
        endTime: newEnd,
        status: 'CONFIRMED',
        notes: reason
          ? [target.notes, `Rescheduled: ${reason}`].filter(Boolean).join(' | ')
          : target.notes,
      },
    });

    return {
      toolName: 'reschedule_appointment',
      success: true,
      data: updated,
      message: `Appointment ${target.id} rescheduled to ${newStart.toISOString()}.`,
    };
  }

  /**
   * 10. Cancel an existing appointment
   */
  private async executeCancelAppointment(
    args: Record<string, any>,
    context: ToolExecutionContext,
  ): Promise<ToolExecutionResult> {
    const rawId = typeof args.appointmentId === 'string' ? args.appointmentId.trim().replace(/^#/, '') : '';
    const reason = typeof args.reason === 'string' ? args.reason.trim() : '';

    const candidates: any[] = await context.db.appointment.findMany({
      where: {
        businessId: context.businessId,
        status: { in: ['CONFIRMED', 'PENDING'] },
        ...(context.contactId && !rawId ? { contactId: context.contactId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    const target = rawId
      ? candidates.find(
          (a) =>
            a.id === rawId ||
            a.id.toUpperCase().startsWith(rawId.toUpperCase()) ||
            a.id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().startsWith(rawId.toUpperCase()),
        )
      : candidates[0];

    if (!target) {
      return {
        toolName: 'cancel_appointment',
        success: false,
        message: 'No active appointment found to cancel.',
      };
    }

    const cancelled = await context.db.appointment.update({
      where: { id: target.id },
      data: {
        status: 'CANCELLED',
        notes: reason
          ? [target.notes, `Cancelled: ${reason}`].filter(Boolean).join(' | ')
          : target.notes,
      },
    });

    return {
      toolName: 'cancel_appointment',
      success: true,
      data: cancelled,
      message: `Appointment ${target.id} has been cancelled.`,
    };
  }

  /**
   * 11. Generate dynamic UPI payment link + QR details from business.settings.upiId
   */
  private async executeGenerateUpiPayment(
    args: Record<string, any>,
    context: ToolExecutionContext,
  ): Promise<ToolExecutionResult> {
    const amount = Number(args.amount);
    const note =
      typeof args.note === 'string' && args.note.trim()
        ? args.note.trim().slice(0, 60)
        : 'Payment';

    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      return {
        toolName: 'generate_upi_payment',
        success: false,
        message: 'Please provide a valid positive payment amount in INR.',
      };
    }

    const business = await context.db.business.findUnique({
      where: { id: context.businessId },
      select: { name: true, settings: true },
    });
    const settings = (business?.settings as Record<string, any>) || {};
    const upiId = typeof settings.upiId === 'string' ? settings.upiId.trim() : '';

    if (!upiId || !upiId.includes('@')) {
      return {
        toolName: 'generate_upi_payment',
        success: false,
        message:
          'Business UPI ID is not configured yet. Let the customer know our team will share payment details shortly.',
      };
    }

    const cleanAmount = amount.toFixed(2);
    const payeeName = encodeURIComponent(String(business?.name || 'Business').trim());
    const encodedNote = encodeURIComponent(note);
    const upiLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${payeeName}&am=${cleanAmount}&cu=INR&tn=${encodedNote}`;

    return {
      toolName: 'generate_upi_payment',
      success: true,
      data: {
        upiId,
        businessName: business?.name || 'Business',
        amount: Number(cleanAmount),
        note,
        upiLink,
      },
      message: `Prepared UPI payment QR and link for Rs ${cleanAmount}.`,
    };
  }
}
