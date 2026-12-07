const express = require("express");
const router = express.Router();

const pool = require("../config/database");
const authMiddleware = require("../middleware/authMiddleware");

const MAX_LOT = 10;

const CONTRACT_SIZES = {
    XAUUSD: 100,
    EURUSD: 100000,
    GBPUSD: 100000,
    USDJPY: 100000,
    BTCUSD: 1,
    ETHUSD: 10
};

const INSTRUMENTS = Object.keys(CONTRACT_SIZES);

function getRequiredMargin(instrument, lot, entryPrice, leverage) {
    const contract = CONTRACT_SIZES[instrument];

    if (!contract || !Number.isFinite(leverage) || leverage < 1) {
        throw new Error("Margin hisoblash ma'lumotlari noto'g'ri");
    }

    // USDJPY margin valyutasi USD.
    // EURUSD va GBPUSD margin valyutasi bazaviy valyuta,
    // uni USD ga konvertatsiya qilish uchun entryPrice ishlatiladi.
    const marginCurrencyValue =
        instrument === "USDJPY"
            ? lot * contract
            : lot * contract * entryPrice;

    return marginCurrencyValue / leverage;
}

// ======================================
// BIRTA INSTRUMENT NARXINI OLISH
// GET /api/trading/price?instrument=XAUUSD
// ======================================
router.get("/price", authMiddleware, async (req, res) => {
    try {
        const instrument = String(
            req.query.instrument || "XAUUSD"
        ).trim().toUpperCase();

        if (!INSTRUMENTS.includes(instrument)) {
            return res.status(400).json({
                success: false,
                message: "Instrument noto'g'ri"
            });
        }

        const [prices] = await pool.execute(
            `SELECT instrument, bid, ask, price_source, updated_at
             FROM trading_prices
             WHERE instrument = ?
             LIMIT 1`,
            [instrument]
        );

        if (!prices.length) {
            return res.status(404).json({
                success: false,
                message: `${instrument} narxi topilmadi`
            });
        }

        return res.json({
            success: true,
            price: prices[0]
        });

    } catch (error) {
        console.error("TRADING PRICE ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Narxni olishda xatolik"
        });
    }
});

// ======================================
// BARCHA INSTRUMENTLAR NARXLARI
// GET /api/trading/prices
// ======================================
router.get("/prices", authMiddleware, async (req, res) => {
    try {
        const [prices] = await pool.execute(
            `SELECT instrument, bid, ask, price_source, updated_at
             FROM trading_prices
             WHERE instrument IN (?, ?, ?, ?, ?, ?)`,
            INSTRUMENTS
        );

        return res.json({
            success: true,
            prices
        });

    } catch (error) {
        console.error("ALL PRICES ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Instrument narxlarini olishda xatolik"
        });
    }
});

// ======================================
// BUY / SELL DEMO ORDER OCHISH
// ======================================
router.post("/order", authMiddleware, async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const userId = req.user.id;

        const instrument = String(
            req.body.instrument || "XAUUSD"
        ).trim().toUpperCase();

        const side = String(req.body.side || "").toLowerCase();
        const lot = Number(req.body.lot_size);

        const sl = req.body.stop_loss === "" ||
                   req.body.stop_loss == null
            ? null
            : Number(req.body.stop_loss);

        const tp = req.body.take_profit === "" ||
                   req.body.take_profit == null
            ? null
            : Number(req.body.take_profit);

        if (!INSTRUMENTS.includes(instrument)) {
            return res.status(400).json({
                success: false,
                message: "Instrument qo'llab-quvvatlanmaydi"
            });
        }

        if (!["buy", "sell"].includes(side)) {
            return res.status(400).json({
                success: false,
                message: "BUY yoki SELL tanlang"
            });
        }

        if (
            !Number.isFinite(lot) ||
            lot < 0.01 ||
            lot > MAX_LOT ||
            Math.round(lot * 100) !== lot * 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Lot 0.01 dan 10.00 gacha bo'lishi kerak"
            });
        }

        if (
            (sl !== null && (!Number.isFinite(sl) || sl <= 0)) ||
            (tp !== null && (!Number.isFinite(tp) || tp <= 0))
        ) {
            return res.status(400).json({
                success: false,
                message: "SL yoki TP qiymati noto'g'ri"
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [accounts] = await connection.execute(
            `SELECT id, balance, margin_used, leverage,
                    account_type, status
             FROM accounts
             WHERE user_id = ?
               AND account_type = 'demo'
               AND status = 'active'
             ORDER BY id ASC
             LIMIT 1
             FOR UPDATE`,
            [userId]
        );

        if (!accounts.length) {
            throw new Error("Faol demo hisob topilmadi");
        }

        const account = accounts[0];

        const [prices] = await connection.execute(
            `SELECT bid, ask, price_source
             FROM trading_prices
             WHERE instrument = ?
             LIMIT 1`,
            [instrument]
        );

        if (!prices.length) {
            throw new Error(`${instrument} narxi mavjud emas`);
        }

        const bid = Number(prices[0].bid);
        const ask = Number(prices[0].ask);

        if (
            !Number.isFinite(bid) ||
            !Number.isFinite(ask) ||
            bid <= 0 ||
            ask < bid
        ) {
            throw new Error(`${instrument} narxi noto'g'ri`);
        }

        const entryPrice = side === "buy" ? ask : bid;

        if (side === "buy") {
            if (sl !== null && sl >= entryPrice) {
                throw new Error(
                    "BUY uchun Stop Loss kirish narxidan past bo'lishi kerak"
                );
            }

            if (tp !== null && tp <= entryPrice) {
                throw new Error(
                    "BUY uchun Take Profit kirish narxidan yuqori bo'lishi kerak"
                );
            }
        } else {
            if (sl !== null && sl <= entryPrice) {
                throw new Error(
                    "SELL uchun Stop Loss kirish narxidan yuqori bo'lishi kerak"
                );
            }

            if (tp !== null && tp >= entryPrice) {
                throw new Error(
                    "SELL uchun Take Profit kirish narxidan past bo'lishi kerak"
                );
            }
        }

        const leverage = Number(account.leverage);

        const requiredMargin = getRequiredMargin(
            instrument,
            lot,
            entryPrice,
            leverage
        );

        const balance = Number(account.balance);
        const marginUsed = Number(account.margin_used);
        const freeMargin = balance - marginUsed;

        if (requiredMargin > freeMargin) {
            throw new Error(
                `Margin yetarli emas. Kerak: $${requiredMargin.toFixed(2)}, mavjud: $${freeMargin.toFixed(2)}`
            );
        }

        const [result] = await connection.execute(
            `INSERT INTO trades
             (
                account_id,
                user_id,
                instrument,
                side,
                lot_size,
                entry_price,
                stop_loss,
                take_profit,
                profit_loss,
                status
             )
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'open')`,
            [
                account.id,
                userId,
                instrument,
                side,
                lot.toFixed(2),
                entryPrice.toFixed(5),
                sl === null ? null : sl.toFixed(5),
                tp === null ? null : tp.toFixed(5)
            ]
        );

        await connection.execute(
            `UPDATE accounts
             SET margin_used = margin_used + ?
             WHERE id = ? AND user_id = ?`,
            [
                requiredMargin.toFixed(8),
                account.id,
                userId
            ]
        );

        await connection.commit();
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: `${instrument} ${side.toUpperCase()} demo order muvaffaqiyatli ochildi`,
            order: {
                id: result.insertId,
                instrument,
                side,
                lot_size: lot,
                entry_price: entryPrice,
                stop_loss: sl,
                take_profit: tp,
                margin: Number(requiredMargin.toFixed(2)),
                status: "open",
                price_source: prices[0].price_source
            }
        });

    } catch (error) {
        if (connection && transactionStarted) {
            await connection.rollback();
        }

        console.error("DEMO ORDER ERROR:", error);

        return res.status(400).json({
            success: false,
            message: error.message || "Demo order ochilmadi"
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ======================================
// OCHIQ DEMO POZITSIYALAR
// GET /api/trading/open
// ======================================
router.get("/open", authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;

        const instrument = req.query.instrument
            ? String(req.query.instrument).trim().toUpperCase()
            : null;

        if (instrument && !INSTRUMENTS.includes(instrument)) {
            return res.status(400).json({
                success: false,
                message: "Instrument noto'g'ri"
            });
        }

        let sql = `
            SELECT
                id,
                instrument,
                side,
                lot_size,
                entry_price,
                stop_loss,
                take_profit,
                profit_loss,
                status,
                created_at
            FROM trades
            WHERE user_id = ?
              AND status = 'open'
        `;

        const params = [userId];

        if (instrument) {
            sql += " AND instrument = ?";
            params.push(instrument);
        }

        sql += " ORDER BY id DESC";

        const [trades] = await pool.query(sql, params);

        return res.json({
            success: true,
            trades
        });

    } catch (error) {
        console.error("OPEN TRADES ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Ochiq pozitsiyalarni yuklashda xatolik"
        });
    }
});

// ======================================
// DEMO POZITSIYANI YOPISH
// ======================================
router.post("/close/:id", authMiddleware, async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const userId = req.user.id;
        const tradeId = Number(req.params.id);

        if (!Number.isSafeInteger(tradeId) || tradeId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Order ID noto'g'ri"
            });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [trades] = await connection.query(
            `SELECT
                id,
                account_id,
                instrument,
                side,
                lot_size,
                entry_price,
                status
             FROM trades
             WHERE id = ? AND user_id = ?
             FOR UPDATE`,
            [tradeId, userId]
        );

        if (!trades.length || trades[0].status !== "open") {
            throw new Error(
                "Ochiq pozitsiya topilmadi yoki allaqachon yopilgan"
            );
        }

        const trade = trades[0];
        const instrument = trade.instrument;

        if (!INSTRUMENTS.includes(instrument)) {
            throw new Error("Pozitsiya instrumenti noto'g'ri");
        }

        const [accounts] = await connection.query(
            `SELECT id, balance, margin_used, leverage
             FROM accounts
             WHERE id = ?
               AND user_id = ?
               AND account_type = 'demo'
             FOR UPDATE`,
            [trade.account_id, userId]
        );

        if (!accounts.length) {
            throw new Error("Demo hisob topilmadi");
        }

        const account = accounts[0];

        const [prices] = await connection.query(
            `SELECT bid, ask
             FROM trading_prices
             WHERE instrument = ?
             LIMIT 1`,
            [instrument]
        );

        if (!prices.length) {
            throw new Error(`${instrument} narxi mavjud emas`);
        }

        const bid = Number(prices[0].bid);
        const ask = Number(prices[0].ask);

        if (
            !Number.isFinite(bid) ||
            !Number.isFinite(ask) ||
            bid <= 0 ||
            ask < bid
        ) {
            throw new Error(`${instrument} narxi noto'g'ri`);
        }

        const lot = Number(trade.lot_size);
        const entryPrice = Number(trade.entry_price);

        const exitPrice = trade.side === "buy" ? bid : ask;

        const difference = trade.side === "buy"
            ? exitPrice - entryPrice
            : entryPrice - exitPrice;

        let profitLoss = difference * lot * CONTRACT_SIZES[instrument];

        // USDJPY foydasi JPY da hosil bo'ladi.
        // Uni USD ga konvertatsiya qilamiz.
        if (instrument === "USDJPY") {
            const conversionRate = profitLoss >= 0 ? ask : bid;
            profitLoss = profitLoss / conversionRate;
        }

        profitLoss = Number(profitLoss.toFixed(8));

        const leverage = Number(account.leverage);

        const margin = getRequiredMargin(
            instrument,
            lot,
            entryPrice,
            leverage
        );

        await connection.query(
            `UPDATE trades
             SET exit_price = ?,
                 profit_loss = ?,
                 status = 'closed',
                 closed_at = NOW()
             WHERE id = ?
               AND user_id = ?
               AND status = 'open'`,
            [
                exitPrice,
                profitLoss,
                tradeId,
                userId
            ]
        );

        await connection.query(
            `UPDATE accounts
             SET balance = balance + ?,
                 margin_used = GREATEST(margin_used - ?, 0)
             WHERE id = ? AND user_id = ?`,
            [
                profitLoss,
                margin,
                account.id,
                userId
            ]
        );

        await connection.commit();
        transactionStarted = false;

        return res.json({
            success: true,
            message: `${instrument} demo pozitsiyasi muvaffaqiyatli yopildi`,
            trade: {
                id: tradeId,
                instrument,
                exit_price: exitPrice,
                profit_loss: profitLoss,
                status: "closed"
            }
        });

    } catch (error) {
        if (connection && transactionStarted) {
            await connection.rollback();
        }

        console.error("CLOSE TRADE ERROR:", error);

        return res.status(400).json({
            success: false,
            message: error.message || "Pozitsiyani yopib bo'lmadi"
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ======================================
// IX CAPITAL - TRADE HISTORY
// ======================================
router.get("/history", authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;

        const [trades] = await pool.query(
            `SELECT
                id,
                instrument,
                side,
                lot_size,
                entry_price,
                exit_price,
                profit_loss,
                status,
                created_at,
                closed_at
             FROM trades
             WHERE user_id = ?
               AND status = 'closed'
             ORDER BY closed_at DESC`,
            [userId]
        );

        return res.json({
            success: true,
            trades
        });

    } catch (error) {
        console.error("TRADE HISTORY ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Savdolar tarixini yuklab bo'lmadi"
        });
    }
});

module.exports = router;
