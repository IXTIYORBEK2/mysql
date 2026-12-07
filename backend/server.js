

require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cors = require("cors");
const path = require("path");
const crypto = require("crypto");
const pool = require("./config/database");

const marketData = require("./config/mt5MarketData");
const app = express();

app.disable("x-powered-by");

app.use(
    helmet({
        contentSecurityPolicy: false
    })
);

// Netlify frontend uchun CORS
const allowedOrigins = [
    "https://ixcapital.netlify.app"
];

app.use(cors({
    origin: function (origin, callback) {
        // Origin bo'lmagan server-to-server so'rovlariga ham ruxsat
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error("CORS: Origin ruxsat etilmagan"));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: [
        "Content-Type",
        "Authorization",
        "x-mt5-token"
    ],
    maxAge: 86400
}));

app.use(express.json({ limit: "2mb" }));

// API so'rovlarini cheklash
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5000,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Server band. Iltimos, qayta urinib ko'ring."
    }
});

app.use(
    express.static(path.join(__dirname, "..", "public"), {
        index: false
    })
);

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        status: "online",
        service: "IX CAPITAL API"
    });
});

// MT5 PRICE BRIDGE
app.post("/internal/mt5-price", async (req, res) => {
    try {
        const token = req.headers["x-mt5-token"];
        const expectedToken = process.env.MT5_BRIDGE_TOKEN;

        if (
            !token ||
            !expectedToken ||
            Buffer.byteLength(token) !== Buffer.byteLength(expectedToken) ||
            !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expectedToken))
        ) {
            return res.status(401).json({
                success: false,
                message: "Ruxsat berilmadi"
            });
        }

        const { instrument, bid, ask } = req.body;
        const allowedInstruments = [
            "XAUUSD", "EURUSD", "GBPUSD",
            "USDJPY", "BTCUSD", "ETHUSD"
        ];

        if (
            !allowedInstruments.includes(instrument) ||
            !Number.isFinite(Number(bid)) ||
            !Number.isFinite(Number(ask)) ||
            Number(bid) <= 0 ||
            Number(ask) < Number(bid)
        ) {
            return res.status(400).json({
                success: false,
                message: "Narx ma'lumotlari noto'g'ri"
            });
        }

        await pool.execute(
            `INSERT INTO trading_prices
                (instrument, bid, ask, price_source)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                bid = VALUES(bid),
                ask = VALUES(ask),
                price_source = VALUES(price_source),
                updated_at = CURRENT_TIMESTAMP`,
            [instrument, Number(bid), Number(ask), "AMARKETS_MT5"]
        );

        res.json({
            success: true,
            instrument,
            message: "MT5 narxi bazaga yozildi"
        });

    } catch (error) {
        console.error("MT5 BRIDGE ERROR:", error);

        res.status(500).json({
            success: false,
            message: "MT5 narxini saqlashda xatolik"
        });
    }
});

// MT5 HISTORICAL CANDLES BRIDGE
app.post("/internal/mt5-candles", (req, res) => {
    try {
        const token = req.headers["x-mt5-token"];
        const expectedToken = process.env.MT5_BRIDGE_TOKEN;

        if (
            !token ||
            !expectedToken ||
            Buffer.byteLength(token) !== Buffer.byteLength(expectedToken) ||
            !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expectedToken))
        ) {
            return res.status(401).json({
                success: false,
                message: "Ruxsat berilmadi"
            });
        }

        const { instrument, timeframe, candles } = req.body;

        if (
            !marketData.instruments.includes(instrument) ||
            !marketData.timeframes.includes(timeframe) ||
            !Array.isArray(candles) ||
            candles.length === 0 ||
            candles.length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "Grafik ma'lumotlari noto'g'ri"
            });
        }

        const validCandles = candles.every(candle => {
            return (
                Number.isInteger(candle.time) &&
                Number.isFinite(candle.open) &&
                Number.isFinite(candle.high) &&
                Number.isFinite(candle.low) &&
                Number.isFinite(candle.close) &&
                candle.low > 0 &&
                candle.high >= Math.max(candle.open, candle.close) &&
                candle.low <= Math.min(candle.open, candle.close)
            );
        });

        if (!validCandles) {
            return res.status(400).json({
                success: false,
                message: "Sham qiymatlari noto'g'ri"
            });
        }

        marketData.candles[instrument][timeframe] = candles
            .slice()
            .sort((a, b) => a.time - b.time);

        marketData.updatedAt[instrument] = marketData.updatedAt[instrument] || {};
        marketData.updatedAt[instrument][timeframe] = new Date().toISOString();

        res.json({
            success: true,
            instrument,
            timeframe,
            count: candles.length
        });

    } catch (error) {
        console.error("MT5 CANDLES ERROR:", error);

        res.status(500).json({
            success: false,
            message: "Shamlarni saqlashda xatolik"
        });
    }
});

// GET MT5 HISTORICAL CANDLES
app.get("/market/candles/:timeframe", (req, res) => {
    const timeframe = req.params.timeframe;
    const instrument = String(req.query.instrument || "XAUUSD").toUpperCase();

    if (
        !marketData.instruments.includes(instrument) ||
        !marketData.timeframes.includes(timeframe)
    ) {
        return res.status(400).json({
            success: false,
            message: "Instrument yoki timeframe noto'g'ri"
        });
    }

    const candles = marketData.candles[instrument][timeframe];

    if (!candles || candles.length === 0) {
        return res.status(503).json({
            success: false,
            instrument,
            timeframe,
            message: "MT5 tarixiy shamlar hali kelmadi"
        });
    }

    res.json({
        success: true,
        instrument,
        timeframe,
        candles,
        updatedAt: marketData.updatedAt[instrument]?.[timeframe] || null
    });
});
app.use("/api", apiLimiter);

// AUTH API
app.use("/api/auth", require("./routes/auth"));

// TRADING ACCOUNTS API
app.use("/api/accounts", require("./routes/accounts"));
// TRADING ENGINE API
app.use("/api/trading", require("./routes/trading"));

// OLD NOTES API - SAQLANADI
app.use("/api/notes", require("./routes/notes"));

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Endpoint topilmadi"
    });
});

app.use((err, req, res, next) => {
    console.error("SERVER ERROR:", err);

    if (res.headersSent) {
        return next(err);
    }

    res.status(err.status || 500).json({
        success: false,
        message: err.status && err.status < 500
            ? err.message
            : "Serverda ichki xatolik yuz berdi"
    });
});
console.log("SERVER FILE LOADED");
console.log("PORT VALUE:", process.env.PORT);
console.log("NODE PROCESS:", process.pid);
const PORT = process.env.PORT || 5000;

app.listen(PORT, "127.0.0.1", () => {
    console.log("================================");
    console.log("         IX CAPITAL");
    console.log("       TRADING API");
    console.log("================================");
    console.log(`Server: http://localhost:${PORT}`);
    console.log("Authentication: ACTIVE");
    console.log("Trading Accounts: ACTIVE");
});




