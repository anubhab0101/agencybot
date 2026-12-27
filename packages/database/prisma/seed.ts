import {
  PrismaClient,
  UserRole,
  ChannelType,
  ChannelStatus,
  ChannelAuthMode,
  KnowledgeType,
  SubscriptionPlan,
  SubscriptionStatus,
  PaymentMethod,
  PaymentStatus,
  ToolType,
  AppointmentStatus,
  ConversationStatus,
  MessageDirection,
  SenderType,
  MessageContentType,
  MessageStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import { NemotronClient } from '@agencybot/ai-engine';

const prisma = new PrismaClient();

async function createPasswordHash(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 2 ** 16,
    timeCost: 3,
    parallelism: 1,
  });
}

async function main() {
  console.log('🚀 Starting AgencyBot database seed...');
  const embeddingClient = process.env.NVIDIA_API_KEY?.trim() ? new NemotronClient() : null;
  if (!embeddingClient) {
    console.log('ℹ️ NVIDIA_API_KEY is not configured; seeded knowledge entries will remain pending until re-indexed.');
  }

  // Bootstrap a privileged account only when explicit credentials are supplied.
  const superAdminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const superAdminPassword = process.env.SEED_ADMIN_PASSWORD;
  let superAdmin: { id: string } | null = null;

  if (superAdminEmail || superAdminPassword) {
    if (!superAdminEmail || !superAdminPassword || superAdminPassword.length < 12) {
      throw new Error('Set both SEED_ADMIN_EMAIL and a SEED_ADMIN_PASSWORD of at least 12 characters');
    }

    console.log(`👤 Seeding SuperAdmin: ${superAdminEmail}`);
    const passwordHash = await createPasswordHash(superAdminPassword);
    superAdmin = await prisma.user.upsert({
      where: { email: superAdminEmail },
      update: {
        name: 'AgencyBot Super Admin',
        role: UserRole.SUPERADMIN,
        isActive: true,
      },
      create: {
        email: superAdminEmail,
        name: 'AgencyBot Super Admin',
        passwordHash,
        role: UserRole.SUPERADMIN,
        isActive: true,
      },
      select: { id: true },
    });
  } else {
    console.log('ℹ️ No bootstrap admin credentials provided; skipping privileged user creation.');
  }

  // 2. Demo Business: Apex Smiles Dental Care
  const businessSlug = 'apex-smiles-dental';
  console.log(`🏢 Seeding Business: Apex Smiles Dental Care (${businessSlug})`);

  const business = await prisma.business.upsert({
    where: { slug: businessSlug },
    update: {
      name: 'Apex Smiles Dental Care',
      industry: 'Healthcare & Dental Care',
      description:
        'Premier cosmetic, restorative, and general family dental practice in San Francisco offering painless care and cutting-edge digital dentistry.',
      isActive: true,
      active: true,
      createdById: superAdmin?.id,
    },
    create: {
      name: 'Apex Smiles Dental Care',
      slug: businessSlug,
      industry: 'Healthcare & Dental Care',
      description:
        'Premier cosmetic, restorative, and general family dental practice in San Francisco offering painless care and cutting-edge digital dentistry.',
      isActive: true,
      active: true,
      createdById: superAdmin?.id,
    },
  });

  // Ensure seed idempotency by cleaning up existing child records for this demo business
  console.log('🧹 Ensuring seed idempotency (clearing previous demo records)...');
  await prisma.message.deleteMany({ where: { businessId: business.id } });
  await prisma.appointment.deleteMany({ where: { businessId: business.id } });
  await prisma.order.deleteMany({ where: { businessId: business.id } });
  await prisma.quote.deleteMany({ where: { businessId: business.id } });
  await prisma.product.deleteMany({ where: { businessId: business.id } });
  await prisma.lead.deleteMany({ where: { businessId: business.id } });
  await prisma.conversation.deleteMany({ where: { businessId: business.id } });
  await prisma.contact.deleteMany({ where: { businessId: business.id } });
  await prisma.paymentRecord.deleteMany({ where: { businessId: business.id } });
  await prisma.payment.deleteMany({ where: { businessId: business.id } });
  await prisma.subscription.deleteMany({ where: { businessId: business.id } });
  await prisma.knowledgeChunk.deleteMany({ where: { businessId: business.id } });
  await prisma.knowledgeEntry.deleteMany({ where: { businessId: business.id } });
  await prisma.knowledgeCategory.deleteMany({ where: { businessId: business.id } });
  await prisma.channel.deleteMany({ where: { businessId: business.id } });
  await prisma.businessTool.deleteMany({ where: { businessId: business.id } });

  // 3. Business Profile
  console.log('📋 Seeding Business Profile...');
  await prisma.businessProfile.upsert({
    where: { businessId: business.id },
    update: {
      address: '100 Market Street, Suite 400, Financial District, San Francisco, CA 94105',
      website: 'https://apexsmilesdental.com',
      defaultLanguage: 'en',
      supportedLanguages: ['en', 'es'],
      tone: 'friendly, empathetic, and professional',
      maxConversationHistory: 10,
      operatingHours: {
        timezone: 'America/Los_Angeles',
        schedule: [
          { day: 1, dayName: 'Monday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 2, dayName: 'Tuesday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 3, dayName: 'Wednesday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 4, dayName: 'Thursday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 5, dayName: 'Friday', isOpen: true, slots: [{ open: '08:30', close: '17:00' }] },
          { day: 6, dayName: 'Saturday', isOpen: true, slots: [{ open: '09:00', close: '14:00' }] },
          { day: 0, dayName: 'Sunday', isOpen: false, slots: [] },
        ],
      },
      contactInfo: {
        phone: '+1 (415) 555-0199',
        emergencyPhone: '+1 (415) 555-0198',
        email: 'care@apexsmilesdental.com',
        whatsapp: '+14155550199',
        instagram: '@apexsmilesdental',
      },
      policies: {
        cancellation:
          'We require at least 24 hours advance notice for appointment cancellations or rescheduling. Cancellations with less than 24 hours notice may incur a $50 late fee.',
        insurance:
          'We accept all major PPO dental plans including Delta Dental, MetLife, Cigna, Aetna, and Guardian. Flexible financing available via CareCredit with 0% interest for 12 months.',
        emergency:
          'For dental emergencies (knocked-out teeth, severe infection, uncontrolled bleeding), call our emergency hotline immediately or visit during operating hours.',
      },
      customFields: {
        leadDentist: 'Dr. Robert Miller, DDS & Dr. Elena Patel, DMD',
        facilityFeatures: ['Digital 3D Cone Beam CT', 'Itero Scanner', 'Nitrous Oxide Sedation'],
        parking: 'Validated parking in the building garage for appointments over 45 minutes.',
      },
      aiInstructions:
        'You are the warm, empathetic, and professional AI Concierge for Apex Smiles Dental Care. You assist patients on WhatsApp and Instagram by answering treatment questions, providing approximate pricing, checking appointment availability, and booking appointments. Never provide formal diagnoses; always reassure the patient and invite them for an in-person dental exam with Dr. Miller or Dr. Patel.',
      greetingMessage:
        'Hello! 👋 Welcome to Apex Smiles Dental Care 🦷✨ I am your AI Patient Assistant. How can I help you today? Whether you would like to book a checkup, have questions about whitening or Invisalign, or need directions, I am here for you!',
      fallbackMessage:
        "I'm not quite sure about that specific detail, but I'd be glad to connect you with our patient care coordinator. Would you like a team member to reach out to you directly?",
      humanHandoffMessage:
        'I am transferring you to our front desk team right now. One of our specialists will reply shortly to assist you!',
    },
    create: {
      businessId: business.id,
      address: '100 Market Street, Suite 400, Financial District, San Francisco, CA 94105',
      website: 'https://apexsmilesdental.com',
      defaultLanguage: 'en',
      supportedLanguages: ['en', 'es'],
      tone: 'friendly, empathetic, and professional',
      maxConversationHistory: 10,
      operatingHours: {
        timezone: 'America/Los_Angeles',
        schedule: [
          { day: 1, dayName: 'Monday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 2, dayName: 'Tuesday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 3, dayName: 'Wednesday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 4, dayName: 'Thursday', isOpen: true, slots: [{ open: '08:30', close: '18:00' }] },
          { day: 5, dayName: 'Friday', isOpen: true, slots: [{ open: '08:30', close: '17:00' }] },
          { day: 6, dayName: 'Saturday', isOpen: true, slots: [{ open: '09:00', close: '14:00' }] },
          { day: 0, dayName: 'Sunday', isOpen: false, slots: [] },
        ],
      },
      contactInfo: {
        phone: '+1 (415) 555-0199',
        emergencyPhone: '+1 (415) 555-0198',
        email: 'care@apexsmilesdental.com',
        whatsapp: '+14155550199',
        instagram: '@apexsmilesdental',
      },
      policies: {
        cancellation:
          'We require at least 24 hours advance notice for appointment cancellations or rescheduling. Cancellations with less than 24 hours notice may incur a $50 late fee.',
        insurance:
          'We accept all major PPO dental plans including Delta Dental, MetLife, Cigna, Aetna, and Guardian. Flexible financing available via CareCredit with 0% interest for 12 months.',
        emergency:
          'For dental emergencies (knocked-out teeth, severe infection, uncontrolled bleeding), call our emergency hotline immediately or visit during operating hours.',
      },
      customFields: {
        leadDentist: 'Dr. Robert Miller, DDS & Dr. Elena Patel, DMD',
        facilityFeatures: ['Digital 3D Cone Beam CT', 'Itero Scanner', 'Nitrous Oxide Sedation'],
        parking: 'Validated parking in the building garage for appointments over 45 minutes.',
      },
      aiInstructions:
        'You are the warm, empathetic, and professional AI Concierge for Apex Smiles Dental Care. You assist patients on WhatsApp and Instagram by answering treatment questions, providing approximate pricing, checking appointment availability, and booking appointments. Never provide formal diagnoses; always reassure the patient and invite them for an in-person dental exam with Dr. Miller or Dr. Patel.',
      greetingMessage:
        'Hello! 👋 Welcome to Apex Smiles Dental Care 🦷✨ I am your AI Patient Assistant. How can I help you today? Whether you would like to book a checkup, have questions about whitening or Invisalign, or need directions, I am here for you!',
      fallbackMessage:
        "I'm not quite sure about that specific detail, but I'd be glad to connect you with our patient care coordinator. Would you like a team member to reach out to you directly?",
      humanHandoffMessage:
        'I am transferring you to our front desk team right now. One of our specialists will reply shortly to assist you!',
    },
  });

  // 4. Agent Configuration
  console.log('🤖 Seeding Agent Config...');
  await prisma.agentConfig.upsert({
    where: { businessId: business.id },
    update: {
      llmProvider: 'nvidia',
      model: 'nvidia/nemotron-3.5-super',
      textModel: 'nvidia/nemotron-3.5-super',
      visionModel: 'nvidia/nemotron-3.5-super-vl',
      embeddingModel: 'nvidia/nv-embedqa-e5-v5',
      temperature: 0.3,
      maxResponseTokens: 1024,
      enableVision: true,
      enableFunctionCalling: true,
      toolsEnabled: ['book_appointment', 'get_service_quote', 'capture_lead'],
      isActive: true,
    },
    create: {
      businessId: business.id,
      systemPrompt:
        'You are the intelligent clinical assistant for Apex Smiles Dental Care. Always be polite, professional, and helpful. Use the knowledge base to answer questions accurately.',
      llmProvider: 'nvidia',
      model: 'nvidia/nemotron-3.5-super',
      textModel: 'nvidia/nemotron-3.5-super',
      visionModel: 'nvidia/nemotron-3.5-super-vl',
      embeddingModel: 'nvidia/nv-embedqa-e5-v5',
      temperature: 0.3,
      maxResponseTokens: 1024,
      enableVision: true,
      enableFunctionCalling: true,
      toolsEnabled: ['book_appointment', 'get_service_quote', 'capture_lead'],
      isActive: true,
    },
  });

  // 5. Channels (WhatsApp & Instagram)
  console.log('📱 Seeding Messaging Channels...');
  await prisma.channel.createMany({
    data: [
      {
        businessId: business.id,
        type: ChannelType.WHATSAPP,
        status: ChannelStatus.CONNECTED,
        authMode: ChannelAuthMode.BAILEYS,
        instanceName: 'apex-whatsapp-primary',
        externalAccountId: '+14155550199',
        automationEnabled: true,
        connectedAt: new Date(),
        lastActiveAt: new Date(),
      },
      {
        businessId: business.id,
        type: ChannelType.INSTAGRAM,
        status: ChannelStatus.CONNECTED,
        authMode: ChannelAuthMode.INSTAGRAM_OAUTH,
        instanceName: 'apex-ig-primary',
        externalAccountId: 'apexsmilesdental',
        automationEnabled: true,
        connectedAt: new Date(),
        lastActiveAt: new Date(),
      },
    ],
    skipDuplicates: true,
  });

  // 6. Knowledge Categories
  console.log('📚 Seeding Knowledge Categories...');
  const catGeneral = await prisma.knowledgeCategory.create({
    data: {
      businessId: business.id,
      name: 'General Clinic Information',
      slug: 'general-clinic-information',
      description: 'Hours, location, parking, amenities, and contact channels',
      sortOrder: 1,
    },
  });

  const catPreventive = await prisma.knowledgeCategory.create({
    data: {
      businessId: business.id,
      name: 'Preventive & Routine Dentistry',
      slug: 'preventive-routine-dentistry',
      description: 'Cleanings, examinations, X-rays, fluoride, and gum health',
      sortOrder: 2,
    },
  });

  const catCosmetic = await prisma.knowledgeCategory.create({
    data: {
      businessId: business.id,
      name: 'Cosmetic & Orthodontics',
      slug: 'cosmetic-orthodontics',
      description: 'Teeth whitening, Invisalign aligners, porcelain veneers, and bonding',
      sortOrder: 3,
    },
  });

  const catRestorative = await prisma.knowledgeCategory.create({
    data: {
      businessId: business.id,
      name: 'Restorative & Surgical Dentistry',
      slug: 'restorative-surgical-dentistry',
      description: 'Fillings, crowns, bridges, dental implants, and root canals',
      sortOrder: 4,
    },
  });

  const catBilling = await prisma.knowledgeCategory.create({
    data: {
      businessId: business.id,
      name: 'Insurance & Financing',
      slug: 'insurance-financing',
      description: 'PPO insurance plans, CareCredit financing, and self-pay packages',
      sortOrder: 5,
    },
  });

  // 7. Knowledge Entries & Knowledge Chunks
  console.log('🧠 Seeding Knowledge Entries & Embeddings...');
  const knowledgeData = [
    {
      categoryId: catGeneral.id,
      title: 'Clinic Hours and Location',
      type: KnowledgeType.FAQ,
      content:
        'Apex Smiles Dental Care is located at 100 Market Street, Suite 400, San Francisco, CA 94105 (Financial District, 2 blocks from Embarcadero BART/Muni station). Operating hours: Monday through Thursday 8:30 AM - 6:00 PM, Friday 8:30 AM - 5:00 PM, Saturday 9:00 AM - 2:00 PM. Closed on Sundays. Validated parking is available in the building basement garage.',
    },
    {
      categoryId: catGeneral.id,
      title: 'Emergency Dental Protocol',
      type: KnowledgeType.FAQ,
      content:
        'If you experience a dental emergency such as severe throbbing toothache, knocked-out permanent tooth, facial swelling, or broken restoration, call our emergency line immediately at +1 (415) 555-0198. For knocked-out teeth, gently rinse the tooth without touching the root, place it in cold milk or saliva, and come to the clinic within 60 minutes for the highest re-implantation success rate.',
    },
    {
      categoryId: catPreventive.id,
      title: 'Comprehensive Dental Exam & Cleaning',
      type: KnowledgeType.SERVICE,
      content:
        'Our comprehensive new patient exam includes digital low-radiation bitewing X-rays, 3D intraoral imaging with our Itero scanner, periodontal pocket depth evaluation, oral cancer screening, and gentle ultrasonic teeth cleaning. Duration: 60 minutes. Cost: $150 - $220 without insurance (100% covered by most PPO insurances as preventive care).',
    },
    {
      categoryId: catCosmetic.id,
      title: 'Zoom! In-Office Professional Teeth Whitening',
      type: KnowledgeType.SERVICE,
      content:
        'Philips Zoom! Whitespeed professional in-office whitening brightens teeth up to 8 shades in a single 60-minute visit. The procedure includes application of protective gum barrier, 25% hydrogen peroxide gel activated by LED light, and post-treatment desensitizing treatment. Includes custom take-home touch-up trays. Promotional price: $399 (regularly $550).',
    },
    {
      categoryId: catCosmetic.id,
      title: 'Invisalign Clear Aligners',
      type: KnowledgeType.SERVICE,
      content:
        'Apex Smiles is a Certified Invisalign Platinum Provider. We use 3D digital simulation so you can preview your future smile before starting. Transparent aligners straighten crowded, spaced, or misaligned teeth discreetly in 6 to 18 months. Treatment ranges from $3,200 to $5,800 depending on complexity. 0% interest monthly financing available from $149/month.',
    },
    {
      categoryId: catRestorative.id,
      title: 'Dental Implants and Crowns',
      type: KnowledgeType.SERVICE,
      content:
        'We replace missing teeth permanently with medical-grade titanium dental implants and custom porcelain crowns. Implants look, feel, and function just like natural teeth and preserve surrounding jawbone structure. Cost per single implant with abutment and crown: $2,800 - $4,200. We offer complimentary 3D CBCT implant consultations.',
    },
    {
      categoryId: catBilling.id,
      title: 'Insurance Plans and CareCredit Financing',
      type: KnowledgeType.FAQ,
      content:
        'We are in-network with Delta Dental Premier, MetLife PDP Plus, Cigna Total DPPO, Guardian, and Aetna Dental. For treatments not fully covered by insurance or for self-pay patients, we partner with CareCredit and Sunbit to provide 6, 12, and 24-month interest-free installment payment plans.',
    },
    {
      categoryId: catGeneral.id,
      title: 'Appointment Rescheduling and Cancellation Policy',
      type: KnowledgeType.POLICY,
      content:
        'We value your time and reserve exclusive dental operatory time for every patient. If you need to reschedule or cancel your appointment, please notify us at least 24 hours in advance by phone, WhatsApp, or email. Late cancellations or no-shows within 24 hours are subject to a $50 cancellation fee.',
    },
  ];

  for (const item of knowledgeData) {
    let embedding: number[] | null = null;
    if (embeddingClient) {
      try {
        const generated = await embeddingClient.generateEmbedding(`${item.title}\n${item.content}`);
        embedding = Array.isArray(generated[0])
          ? (generated as number[][])[0] || null
          : (generated as number[]);
        if (
          !embedding ||
          embedding.length !== 1024 ||
          embedding.some((value) => typeof value !== 'number' || !Number.isFinite(value))
        ) {
          throw new Error('NVIDIA embedding response did not match the configured 1024-dimensional model');
        }
      } catch {
        embedding = null;
        console.warn(`⚠️ Could not embed seeded knowledge entry "${item.title}"; it will need re-indexing.`);
      }
    }

    const entry = await prisma.knowledgeEntry.create({
      data: {
        businessId: business.id,
        categoryId: item.categoryId,
        title: item.title,
        content: item.content,
        type: item.type,
        metadata: { indexingStatus: embedding ? 'READY' : 'PENDING' },
      },
    });

    await prisma.knowledgeChunk.create({
      data: {
        entryId: entry.id,
        businessId: business.id,
        chunkIndex: 0,
        content: item.content,
        tokenCount: Math.ceil(item.content.length / 4),
        embedding: embedding ? JSON.stringify(embedding) : null,
      },
    });
  }

  // 8. Business Tools (Function Calling Tools)
  console.log('🛠️ Seeding Business Tools...');
  await prisma.businessTool.createMany({
    data: [
      {
        businessId: business.id,
        name: 'book_appointment',
        displayName: 'Book Dental Appointment',
        description:
          'Books a dental visit or consultation for a patient given their requested service, date, and preferred time slot.',
        type: ToolType.APPOINTMENT,
        inputSchema: {
          type: 'object',
          properties: {
            service: {
              type: 'string',
              description: 'Dental service requested (e.g., Cleaning & Exam, Teeth Whitening, Invisalign Consult, Emergency)',
            },
            appointmentDate: {
              type: 'string',
              description: 'Requested appointment date in YYYY-MM-DD format',
            },
            timeSlot: {
              type: 'string',
              description: 'Requested time slot e.g. "09:30 AM", "02:00 PM"',
            },
            patientName: {
              type: 'string',
              description: 'Full name of the patient',
            },
            patientPhone: {
              type: 'string',
              description: 'Patient mobile phone number',
            },
            notes: {
              type: 'string',
              description: 'Any dental symptoms, insurance name, or medical notes',
            },
          },
          required: ['service', 'appointmentDate', 'timeSlot', 'patientName', 'patientPhone'],
        },
        config: {
          calendarId: 'primary-clinic-calendar',
          autoConfirm: false,
          notificationEmail: 'care@apexsmilesdental.com',
        },
        isActive: true,
      },
      {
        businessId: business.id,
        name: 'get_service_quote',
        displayName: 'Dental Cost Estimator',
        description:
          'Calculates estimated dental treatment fees based on procedure, insurance coverage status, and financing options.',
        type: ToolType.QUOTE,
        inputSchema: {
          type: 'object',
          properties: {
            treatmentName: {
              type: 'string',
              description: 'Name of the procedure (e.g. Whitening, Cleaning, Invisalign, Implant, Crown)',
            },
            insuranceProvider: {
              type: 'string',
              description: 'Insurance provider name or "None" / "Self-Pay"',
            },
            needsFinancing: {
              type: 'boolean',
              description: 'Whether patient is interested in monthly installment options',
            },
          },
          required: ['treatmentName'],
        },
        config: {
          currency: 'USD',
          taxRate: 0.0,
        },
        isActive: true,
      },
      {
        businessId: business.id,
        name: 'capture_lead',
        displayName: 'Capture Patient Lead',
        description:
          'Captures patient contact details for follow-up by the patient coordinator when patient is not ready to book immediately.',
        type: ToolType.LEAD_CAPTURE,
        inputSchema: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'Patient full name',
            },
            phone: {
              type: 'string',
              description: 'Patient phone number',
            },
            email: {
              type: 'string',
              description: 'Patient email address',
            },
            interest: {
              type: 'string',
              description: 'Treatment or inquiry interest',
            },
            urgency: {
              type: 'string',
              enum: ['URGENT', 'THIS_WEEK', 'THIS_MONTH', 'JUST_BROWSING'],
              description: 'Urgency level of the lead',
            },
          },
          required: ['name', 'phone'],
        },
        config: {
          autoNotifyCoordinator: true,
          defaultStatus: 'NEW',
        },
        isActive: true,
      },
    ],
    skipDuplicates: true,
  });

  // 9. Subscription & Payment
  console.log('💳 Seeding Subscription & Payment...');
  const subscription = await prisma.subscription.create({
    data: {
      businessId: business.id,
      plan: SubscriptionPlan.GROWTH,
      monthlyAmount: 199.0,
      status: SubscriptionStatus.ACTIVE,
      messageLimit: 10000,
      channelLimit: 4,
      startDate: new Date(),
      nextRenewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      notes: 'AgencyBot Growth Tier - WhatsApp + Instagram with full RAG knowledge search and tools',
    },
  });

  await prisma.payment.create({
    data: {
      businessId: business.id,
      subscriptionId: subscription.id,
      amount: 199.0,
      method: PaymentMethod.BANK_TRANSFER,
      status: PaymentStatus.RECEIVED,
      paymentDate: new Date(),
      reference: 'INV-APEX-2026-001',
      notes: 'Initial activation subscription payment verified',
    },
  });

  // 10. Sample Contact, Conversation, Message, and Appointment
  console.log('💬 Seeding Sample Patient Conversation & Appointment...');
  const channel = await prisma.channel.findFirst({
    where: { businessId: business.id, type: ChannelType.WHATSAPP },
  });

  if (channel) {
    const contact = await prisma.contact.create({
      data: {
        businessId: business.id,
        platformId: '14155550212@s.whatsapp.net',
        platform: ChannelType.WHATSAPP,
        name: 'Sarah Jenkins',
        phone: '+14155550212',
        email: 'sarah.jenkins@example.com',
        tags: ['vip', 'cosmetic-inquiry'],
        preferredLanguage: 'en',
      },
    });

    const conversation = await prisma.conversation.create({
      data: {
        businessId: business.id,
        channelId: channel.id,
        contactId: contact.id,
        platform: ChannelType.WHATSAPP,
        status: ConversationStatus.ACTIVE,
        messageCount: 2,
        detectedLanguage: 'en',
        lastMessageAt: new Date(),
      },
    });

    await prisma.message.createMany({
      data: [
        {
          conversationId: conversation.id,
          businessId: business.id,
          direction: MessageDirection.INBOUND,
          senderType: SenderType.CUSTOMER,
          contentType: MessageContentType.TEXT,
          content: 'Hi! Could you tell me how much Zoom! teeth whitening costs and if you have availability this Friday?',
          textContent: 'Hi! Could you tell me how much Zoom! teeth whitening costs and if you have availability this Friday?',
          status: MessageStatus.READ,
        },
        {
          conversationId: conversation.id,
          businessId: business.id,
          direction: MessageDirection.OUTBOUND,
          senderType: SenderType.AI,
          contentType: MessageContentType.TEXT,
          content:
            'Hello Sarah! 👋 Our Philips Zoom! In-Office Teeth Whitening is currently on special for $399 (regularly $550), which includes custom take-home touch-up trays. ✨ We have openings this Friday at 10:00 AM and 2:30 PM. Would you like me to reserve the 10:00 AM slot for you?',
          textContent:
            'Hello Sarah! 👋 Our Philips Zoom! In-Office Teeth Whitening is currently on special for $399 (regularly $550), which includes custom take-home touch-up trays. ✨ We have openings this Friday at 10:00 AM and 2:30 PM. Would you like me to reserve the 10:00 AM slot for you?',
          status: MessageStatus.DELIVERED,
          aiMetadata: {
            model: 'nvidia/nemotron-3.5-super',
            tokensUsed: 142,
            ragSources: ['Zoom! In-Office Professional Teeth Whitening'],
          },
        },
      ],
    });

    const appointmentDate = new Date();
    appointmentDate.setDate(appointmentDate.getDate() + 3); // 3 days from now
    appointmentDate.setHours(10, 0, 0, 0);

    await prisma.appointment.create({
      data: {
        businessId: business.id,
        contactId: contact.id,
        conversationId: conversation.id,
        service: 'Zoom! Teeth Whitening Consultation',
        appointmentDate,
        timeSlot: '10:00 AM',
        status: AppointmentStatus.PENDING,
        notes: 'Patient requested teeth whitening special offer via WhatsApp.',
      },
    });
  }

  console.log('✅ AgencyBot seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Error during seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
