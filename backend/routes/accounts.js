
const express = require("express");
const router = express.Router();

const pool = require("../config/database");
const authMiddleware = require("../middleware/authMiddleware");

// Faqat o'z hisoblarini ko'rish
router.get("/", authMiddleware, async (req, res) => {
    try {
        const [accounts] = await pool.execute(
            `SELECT
                id,
                account_number,
                account_type,
                account_name,
                currency,
                balance,
                leverage,
                status,
                created_at
             FROM accounts
             WHERE user_id = ?
             ORDER BY id DESC`,
            [req.user.id]
        );

        return res.json({
            success: true,
            accounts
        });

    } catch (error) {
        console.error("ACCOUNTS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Hisoblarni olishda xatolik"
        });
    }
});

module.exports = router;
