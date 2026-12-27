import { spawnSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import bcrypt from "bcryptjs"
import config from "./app/config"
import { prisma } from "./app/lib/prisma"
import {
    PaymentStatus,
    Role,
    ServiceType,
    ShipmentStatus,
    UserStatus,
} from "./generated/prisma/enums"

// Minimum tables/columns the generated Prisma client expects.
const REQUIRED_SCHEMA: Record<string, string[]> = {
    users: ["id", "email", "password", "status", "role"],
    zones: ["id", "name", "code"],
    hubs: ["id", "code", "zoneId"],
    shipments: ["id", "trackingNumber", "customerId", "status"],
    shipment_events: ["id", "shipmentId", "status"],
    hub_transfers: ["id", "shipmentId", "fromHubId", "toHubId"],
    pricing_rules: ["id", "serviceType", "baseCents", "perKgCents", "crossZoneCents"],
    payments: ["id", "shipmentId", "status"],
    courier_earnings: ["id", "shipmentId", "courierId", "amountCents"],
    notifications: ["id", "userId", "message"],
    audit_logs: ["id", "action", "entity", "entityId"],
}

const ZONES = [
    { name: "Dhaka", code: "DHK" },
    { name: "Chattogram", code: "CTG" },
    { name: "Khulna", code: "KHL" },
    { name: "Rajshahi", code: "RJH" },
    { name: "Sylhet", code: "SYL" },
]

const HUBS = [
    { code: "DHK-01", name: "Dhaka Central Hub", address: "Dhaka, Bangladesh", zoneCode: "DHK" },
    { code: "DHK-02", name: "Dhaka North Hub", address: "Uttara, Dhaka, Bangladesh", zoneCode: "DHK" },
    { code: "CTG-01", name: "Chattogram Central Hub", address: "Chattogram, Bangladesh", zoneCode: "CTG" },
    { code: "KHL-01", name: "Khulna Central Hub", address: "Khulna, Bangladesh", zoneCode: "KHL" },
    { code: "RJH-01", name: "Rajshahi Central Hub", address: "Rajshahi, Bangladesh", zoneCode: "RJH" },
    { code: "SYL-01", name: "Sylhet Central Hub", address: "Sylhet, Bangladesh", zoneCode: "SYL" },
]

const PRICING_RULES = [
    { serviceType: ServiceType.STANDARD, baseCents: 200, perKgCents: 100, crossZoneCents: 100 },
    { serviceType: ServiceType.EXPRESS, baseCents: 400, perKgCents: 150, crossZoneCents: 200 },
]

const SEED_USERS = [
    {
        name: "Demo Admin",
        email: "admin@example.com",
        password: process.env.SEED_ADMIN_PASSWORD || "Admin@123",
        role: Role.ADMIN,
        phone: "+8801710000001",
    },
    {
        name: "Demo Courier",
        email: "courier@example.com",
        password: process.env.SEED_COURIER_PASSWORD || "Courier@123",
        role: Role.COURIER,
        phone: "+8801710000002",
    },
    {
        name: "Demo Customer",
        email: "customer@example.com",
        password: process.env.SEED_CUSTOMER_PASSWORD || "Customer@123",
        role: Role.CUSTOMER,
        phone: "+8801710000003",
    },
    {
        name: "Second Courier",
        email: "courier2@example.com",
        password: process.env.SEED_COURIER_PASSWORD || "Courier@123",
        role: Role.COURIER,
        phone: "+8801710000004",
    },
    {
        name: "Second Customer",
        email: "customer2@example.com",
        password: process.env.SEED_CUSTOMER_PASSWORD || "Customer@123",
        role: Role.CUSTOMER,
        phone: "+8801710000005",
    },
]

const STATUS_NOTES: Partial<Record<ShipmentStatus, string>> = {
    [ShipmentStatus.AWAITING_PAYMENT]: "Shipment created, waiting for payment.",
    [ShipmentStatus.PICKUP_REQUESTED]: "Pickup scheduled by customer.",
    [ShipmentStatus.COURIER_ASSIGNED]: "Courier assigned for pickup.",
    [ShipmentStatus.PICKED_UP]: "Parcel picked up from sender.",
    [ShipmentStatus.AT_ORIGIN_HUB]: "Parcel arrived at origin hub.",
    [ShipmentStatus.IN_TRANSIT]: "Parcel is in transit between hubs.",
    [ShipmentStatus.AT_DESTINATION_HUB]: "Parcel arrived at destination hub.",
    [ShipmentStatus.OUT_FOR_DELIVERY]: "Courier is out for delivery.",
    [ShipmentStatus.DELIVERY_FAILED]: "Delivery attempt failed; recipient unavailable.",
    [ShipmentStatus.DELIVERED]: "Parcel delivered successfully.",
}

const STATUS_NOTIFICATIONS: Partial<Record<ShipmentStatus, string>> = {
    [ShipmentStatus.AWAITING_PAYMENT]: "Your shipment has been created. Please complete the payment.",
    [ShipmentStatus.PICKED_UP]: "Your parcel has been picked up and is on its way.",
    [ShipmentStatus.IN_TRANSIT]: "Your parcel is in transit between hubs.",
    [ShipmentStatus.OUT_FOR_DELIVERY]: "Your parcel is out for delivery today.",
    [ShipmentStatus.DELIVERY_FAILED]: "Delivery failed. We will retry shortly.",
    [ShipmentStatus.DELIVERED]: "Your parcel has been delivered. Thank you for using our service!",
}

interface SampleShipment {
    trackingNumber: string
    customerEmail: string
    courierEmail?: string
    originHubCode: string
    destinationHubCode: string
    senderName: string
    senderPhone: string
    pickupAddress: string
    recipientName: string
    recipientPhone: string
    deliveryAddress: string
    description: string
    weightGrams: number
    serviceType: ServiceType
    paymentStatus: PaymentStatus
    deliveryAttempts?: number
    timeline: ShipmentStatus[]
    withTransfer?: boolean
    withEarning?: boolean
    hoursAgo: number
}

const SAMPLE_SHIPMENTS: SampleShipment[] = [
    {
        trackingNumber: "TRK-20260001",
        customerEmail: "customer@example.com",
        courierEmail: "courier@example.com",
        originHubCode: "DHK-01",
        destinationHubCode: "KHL-01",
        senderName: "Demo Customer",
        senderPhone: "+8801710000003",
        pickupAddress: "Banani, Dhaka",
        recipientName: "Rahim Uddin",
        recipientPhone: "+8801811000001",
        deliveryAddress: "Sonadanga, Khulna",
        description: "Documents and small parcel",
        weightGrams: 1500,
        serviceType: ServiceType.STANDARD,
        paymentStatus: PaymentStatus.PAID,
        timeline: [
            ShipmentStatus.AWAITING_PAYMENT,
            ShipmentStatus.PICKUP_REQUESTED,
            ShipmentStatus.COURIER_ASSIGNED,
            ShipmentStatus.PICKED_UP,
            ShipmentStatus.AT_ORIGIN_HUB,
            ShipmentStatus.IN_TRANSIT,
            ShipmentStatus.AT_DESTINATION_HUB,
            ShipmentStatus.OUT_FOR_DELIVERY,
            ShipmentStatus.DELIVERED,
        ],
        withTransfer: true,
        withEarning: true,
        hoursAgo: 96,
    },
    {
        trackingNumber: "TRK-20260002",
        customerEmail: "customer@example.com",
        courierEmail: "courier@example.com",
        originHubCode: "DHK-01",
        destinationHubCode: "DHK-02",
        senderName: "Demo Customer",
        senderPhone: "+8801710000003",
        pickupAddress: "Gulshan, Dhaka",
        recipientName: "Sadia Islam",
        recipientPhone: "+8801811000002",
        deliveryAddress: "Uttara, Dhaka",
        description: "Gift box",
        weightGrams: 800,
        serviceType: ServiceType.EXPRESS,
        paymentStatus: PaymentStatus.PAID,
        timeline: [
            ShipmentStatus.AWAITING_PAYMENT,
            ShipmentStatus.PICKUP_REQUESTED,
            ShipmentStatus.COURIER_ASSIGNED,
            ShipmentStatus.PICKED_UP,
            ShipmentStatus.AT_ORIGIN_HUB,
            ShipmentStatus.IN_TRANSIT,
            ShipmentStatus.AT_DESTINATION_HUB,
            ShipmentStatus.OUT_FOR_DELIVERY,
        ],
        withTransfer: true,
        hoursAgo: 30,
    },
    {
        trackingNumber: "TRK-20260003",
        customerEmail: "customer2@example.com",
        courierEmail: "courier2@example.com",
        originHubCode: "DHK-01",
        destinationHubCode: "CTG-01",
        senderName: "Second Customer",
        senderPhone: "+8801710000005",
        pickupAddress: "Mirpur, Dhaka",
        recipientName: "Karim Ahmed",
        recipientPhone: "+8801811000003",
        deliveryAddress: "Agrabad, Chattogram",
        description: "Electronics accessories",
        weightGrams: 2200,
        serviceType: ServiceType.EXPRESS,
        paymentStatus: PaymentStatus.PAID,
        timeline: [
            ShipmentStatus.AWAITING_PAYMENT,
            ShipmentStatus.PICKUP_REQUESTED,
            ShipmentStatus.COURIER_ASSIGNED,
            ShipmentStatus.PICKED_UP,
            ShipmentStatus.AT_ORIGIN_HUB,
            ShipmentStatus.IN_TRANSIT,
        ],
        withTransfer: true,
        hoursAgo: 18,
    },
    {
        trackingNumber: "TRK-20260004",
        customerEmail: "customer2@example.com",
        originHubCode: "KHL-01",
        destinationHubCode: "DHK-01",
        senderName: "Second Customer",
        senderPhone: "+8801710000005",
        pickupAddress: "Daulatpur, Khulna",
        recipientName: "Nusrat Jahan",
        recipientPhone: "+8801811000004",
        deliveryAddress: "Dhanmondi, Dhaka",
        description: "Books",
        weightGrams: 1200,
        serviceType: ServiceType.STANDARD,
        paymentStatus: PaymentStatus.PENDING,
        timeline: [ShipmentStatus.AWAITING_PAYMENT],
        hoursAgo: 2,
    },
    {
        trackingNumber: "TRK-20260005",
        customerEmail: "customer@example.com",
        courierEmail: "courier2@example.com",
        originHubCode: "DHK-02",
        destinationHubCode: "SYL-01",
        senderName: "Demo Customer",
        senderPhone: "+8801710000003",
        pickupAddress: "Uttara, Dhaka",
        recipientName: "Tanvir Hasan",
        recipientPhone: "+8801811000005",
        deliveryAddress: "Zindabazar, Sylhet",
        description: "Clothing package",
        weightGrams: 3000,
        serviceType: ServiceType.STANDARD,
        paymentStatus: PaymentStatus.PAID,
        deliveryAttempts: 1,
        timeline: [
            ShipmentStatus.AWAITING_PAYMENT,
            ShipmentStatus.PICKUP_REQUESTED,
            ShipmentStatus.COURIER_ASSIGNED,
            ShipmentStatus.PICKED_UP,
            ShipmentStatus.AT_ORIGIN_HUB,
            ShipmentStatus.IN_TRANSIT,
            ShipmentStatus.AT_DESTINATION_HUB,
            ShipmentStatus.OUT_FOR_DELIVERY,
            ShipmentStatus.DELIVERY_FAILED,
        ],
        withTransfer: true,
        hoursAgo: 50,
    },
]

export interface SeedResult {
    schemaPushed: boolean
    zones: number
    hubs: number
    pricingRules: number
    users: number
    sampleShipments: number
}

let seedInFlight: Promise<SeedResult> | null = null

const isSchemaInSync = async () => {
    const columns = await prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
    `

    const available = new Map<string, Set<string>>()
    for (const { table_name, column_name } of columns) {
        if (!available.has(table_name)) available.set(table_name, new Set())
        available.get(table_name)?.add(column_name)
    }

    return Object.entries(REQUIRED_SCHEMA).every(([table, requiredColumns]) =>
        requiredColumns.every((column) => available.get(table)?.has(column)),
    )
}

const ensureSchema = async () => {
    if (await isSchemaInSync()) return false

    console.log("[seed] Database schema is out of sync. Running prisma db push...")
    const prismaCli = path.join(process.cwd(), "node_modules", "prisma", "build", "index.js")
    const args = ["db", "push"]
    // Never allow destructive changes in production; fail loudly instead.
    if (config.node_env !== "production") args.push("--accept-data-loss")

    const result = spawnSync(process.execPath, [prismaCli, ...args], {
        cwd: process.cwd(),
        stdio: "inherit",
        env: process.env,
    })

    if (result.error) throw result.error
    if (result.status !== 0) {
        throw new Error(`prisma db push failed (exit code ${result.status})`)
    }

    return true
}

const calculateAmountCents = (
    weightGrams: number,
    serviceType: ServiceType,
    isCrossZone: boolean,
    rules: Map<ServiceType, { baseCents: number; perKgCents: number; crossZoneCents: number }>,
) => {
    const rule = rules.get(serviceType)
    if (!rule) throw new Error(`Missing pricing rule for ${serviceType}`)
    const billableKg = Math.ceil(weightGrams / 1000)
    return rule.baseCents + rule.perKgCents * billableKg + (isCrossZone ? rule.crossZoneCents : 0)
}

const seedReferenceData = async () => {
    const zoneIds = new Map<string, string>()
    for (const zone of ZONES) {
        const record = await prisma.zone.upsert({
            where: { code: zone.code },
            update: {},
            create: zone,
        })
        zoneIds.set(zone.code, record.id)
    }

    const hubIds = new Map<string, { id: string; zoneId: string }>()
    for (const hub of HUBS) {
        const zoneId = zoneIds.get(hub.zoneCode)
        if (!zoneId) throw new Error(`Missing zone ${hub.zoneCode} for hub ${hub.code}`)
        const record = await prisma.hub.upsert({
            where: { code: hub.code },
            update: {},
            create: {
                code: hub.code,
                name: hub.name,
                address: hub.address,
                zoneId,
            },
        })
        hubIds.set(hub.code, { id: record.id, zoneId })
    }

    const pricingRules = new Map<
        ServiceType,
        { baseCents: number; perKgCents: number; crossZoneCents: number }
    >()
    for (const rule of PRICING_RULES) {
        const record = await prisma.pricingRule.upsert({
            where: { serviceType: rule.serviceType },
            update: {},
            create: rule,
        })
        pricingRules.set(record.serviceType, record)
    }

    const saltRounds = Number(config.bcrypt_salt_rounds) || 10
    const userIds = new Map<string, string>()
    for (const user of SEED_USERS) {
        const existing = await prisma.user.findUnique({ where: { email: user.email } })
        if (existing) {
            userIds.set(user.email, existing.id)
            continue
        }

        const hashedPassword = await bcrypt.hash(user.password, saltRounds)
        const record = await prisma.user.create({
            data: {
                name: user.name,
                email: user.email,
                password: hashedPassword,
                phone: user.phone,
                role: user.role,
                status: UserStatus.ACTIVE,
                emailVerified: true,
            },
        })
        userIds.set(user.email, record.id)
    }

    return { zoneIds, hubIds, pricingRules, userIds }
}

const seedSampleShipments = async ({
    hubIds,
    pricingRules,
    userIds,
}: {
    hubIds: Map<string, { id: string; zoneId: string }>
    pricingRules: Map<
        ServiceType,
        { baseCents: number; perKgCents: number; crossZoneCents: number }
    >
    userIds: Map<string, string>
}) => {
    if ((await prisma.shipment.count()) > 0) return 0

    const now = Date.now()

    await prisma.$transaction(async (tx) => {
        for (const sample of SAMPLE_SHIPMENTS) {
            const origin = hubIds.get(sample.originHubCode)
            const destination = hubIds.get(sample.destinationHubCode)
            const customerId = userIds.get(sample.customerEmail)
            const courierId = sample.courierEmail ? userIds.get(sample.courierEmail) : null

            if (!origin || !destination || !customerId) {
                throw new Error(`Invalid seed references for ${sample.trackingNumber}`)
            }

            const isCrossZone = origin.zoneId !== destination.zoneId
            const amountCents = calculateAmountCents(
                sample.weightGrams,
                sample.serviceType,
                isCrossZone,
                pricingRules,
            )
            const startMs = now - sample.hoursAgo * 60 * 60 * 1000
            const stepMs = Math.floor(
                ((sample.hoursAgo - 1) * 60 * 60 * 1000) / Math.max(sample.timeline.length - 1, 1),
            )
            const pickupAt = new Date(startMs + stepMs)

            const shipment = await tx.shipment.create({
                data: {
                    trackingNumber: sample.trackingNumber,
                    customerId,
                    courierId,
                    originHubId: origin.id,
                    destinationHubId: destination.id,
                    senderName: sample.senderName,
                    senderPhone: sample.senderPhone,
                    pickupAddress: sample.pickupAddress,
                    recipientName: sample.recipientName,
                    recipientPhone: sample.recipientPhone,
                    deliveryAddress: sample.deliveryAddress,
                    description: sample.description,
                    weightGrams: sample.weightGrams,
                    serviceType: sample.serviceType,
                    amountCents,
                    currency: "USD",
                    pickupAt,
                    status: sample.timeline[sample.timeline.length - 1],
                    deliveryAttempts: sample.deliveryAttempts ?? 0,
                },
            })

            const eventCount = sample.timeline.length
            for (let index = 0; index < eventCount; index++) {
                const status = sample.timeline[index]
                await tx.shipmentEvent.create({
                    data: {
                        shipmentId: shipment.id,
                        actorId:
                            status === ShipmentStatus.AWAITING_PAYMENT
                                ? customerId
                                : (courierId ?? null),
                        fromStatus: index > 0 ? sample.timeline[index - 1] : null,
                        status,
                        note: STATUS_NOTES[status] ?? null,
                        createdAt: new Date(startMs + index * stepMs),
                    },
                })
            }

            if (sample.withTransfer && courierId) {
                const transitIndex = sample.timeline.indexOf(ShipmentStatus.IN_TRANSIT)
                const departedAt = new Date(startMs + transitIndex * stepMs)
                const arrivedIndex = sample.timeline.indexOf(ShipmentStatus.AT_DESTINATION_HUB)
                const arrivedAt =
                    arrivedIndex > transitIndex
                        ? new Date(startMs + arrivedIndex * stepMs)
                        : null

                await tx.hubTransfer.create({
                    data: {
                        shipmentId: shipment.id,
                        fromHubId: origin.id,
                        toHubId: destination.id,
                        courierId,
                        departedAt,
                        arrivedAt,
                        note: isCrossZone ? "Cross-zone hub transfer" : "Local hub transfer",
                    },
                })
            }

            const isPaid = sample.paymentStatus === PaymentStatus.PAID
            await tx.payment.create({
                data: {
                    shipmentId: shipment.id,
                    attempt: 1,
                    amountCents,
                    currency: "USD",
                    status: sample.paymentStatus,
                    paidAt: isPaid ? new Date(startMs) : null,
                    stripePaymentIntentId: isPaid ? `pi_seed_${sample.trackingNumber}` : null,
                },
            })

            if (sample.withEarning && courierId) {
                await tx.courierEarning.create({
                    data: {
                        shipmentId: shipment.id,
                        courierId,
                        amountCents: Math.round(amountCents * 0.3),
                        currency: "USD",
                    },
                })
            }

            const currentStatus = sample.timeline[eventCount - 1]
            const message = STATUS_NOTIFICATIONS[currentStatus]
            if (message) {
                await tx.notification.create({
                    data: {
                        userId: customerId,
                        message: `${sample.trackingNumber}: ${message}`,
                    },
                })
            }
        }

        await tx.auditLog.create({
            data: {
                action: "INITIAL_SEED",
                entity: "System",
                entityId: "seed",
                details: { sampleShipments: SAMPLE_SHIPMENTS.length },
            },
        })
    })

    return SAMPLE_SHIPMENTS.length
}

export const seedDatabase = async (): Promise<SeedResult> => {
    if (seedInFlight) return seedInFlight

    seedInFlight = (async () => {
        const schemaPushed = await ensureSchema()

        const { zoneIds, hubIds, pricingRules, userIds } = await seedReferenceData()
        const sampleShipments = await seedSampleShipments({ hubIds, pricingRules, userIds })

        const result: SeedResult = {
            schemaPushed,
            zones: zoneIds.size,
            hubs: hubIds.size,
            pricingRules: pricingRules.size,
            users: userIds.size,
            sampleShipments,
        }

        console.log("[seed] Database ready:", result)
        return result
    })()

    try {
        return await seedInFlight
    } finally {
        seedInFlight = null
    }
}

const isDirectExecution = () => {
    if (!process.argv[1]) return false
    try {
        return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
    } catch {
        return false
    }
}

if (isDirectExecution()) {
    seedDatabase()
        .then(() => {
            console.log("\n[seed] Demo login credentials:")
            for (const user of SEED_USERS) {
                console.log(`  ${user.role.padEnd(8)} ${user.email} / ${user.password}`)
            }
        })
        .catch((error) => {
            console.error("[seed] Seed failed:", error)
            process.exitCode = 1
        })
        .finally(async () => {
            await prisma.$disconnect()
        })
}
