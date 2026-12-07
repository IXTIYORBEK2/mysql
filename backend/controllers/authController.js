
const pool = require("../config/database");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

function createToken(user) {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET sozlanmagan");
    }

    return jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );
}

// REGISTER
exports.register = async (req, res) => {
    const { full_name, email, password } = req.body;

    let connection;

    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        const normalizedEmail = email.toLowerCase().trim();

        const [existing] = await connection.execute(
            "SELECT id FROM users WHERE email = ? LIMIT 1",
            [normalizedEmail]
        );

        if (existing.length > 0) {
            await connection.rollback();

            return res.status(409).json({
                success: false,
                message: "Bu email allaqachon ro'yxatdan o'tgan"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const [userResult] = await connection.execute(
            `INSERT INTO users
             (full_name, email, password_hash, role, is_active)
             VALUES (?, ?, ?, 'user', 1)`,
            [full_name.trim(), normalizedEmail, passwordHash]
        );

        const userId = userResult.insertId;

        const accountNumber =
            "IX" + Date.now().toString() +
            crypto.randomBytes(4).toString("hex").toUpperCase();

        await connection.execute(
            `INSERT INTO accounts
             (account_number, user_id, account_type,
              account_name, currency, balance, leverage, status)
             VALUES (?, ?, 'demo', 'Standard', 'USD', 10000, 100, 'active')`,
            [accountNumber, userId]
        );

        await connection.commit();

        const user = {
            id: userId,
            full_name: full_name.trim(),
            email: normalizedEmail,
            role: "user"
        };

        const token = createToken(user);

        return res.status(201).json({
            success: true,
            message: "IX CAPITAL hisobingiz yaratildi",
            token,
            user,
            account: {
                account_number: accountNumber,
                account_type: "demo",
                balance: "10000.00000000",
                currency: "USD",
                leverage: 100
            }
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        console.error("REGISTER ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Ro'yxatdan o'tishda xatolik yuz berdi"
        });

    } finally {
        if (connection) connection.release();
    }
};

// LOGIN
exports.login = async (req, res) => {
    try {
        const email = req.body.email.toLowerCase().trim();
        const { password } = req.body;

        const [users] = await pool.execute(
            `SELECT id, full_name, email, password_hash,
                    role, is_active
             FROM users
             WHERE email = ?
             LIMIT 1`,
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Email yoki parol noto'g'ri"
            });
        }

        const user = users[0];

        if (!user.is_active) {
            return res.status(403).json({
                success: false,
                message: "Hisobingiz faol emas"
            });
        }

        const validPassword = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!validPassword) {
            return res.status(401).json({
                success: false,
                message: "Email yoki parol noto'g'ri"
            });
        }

        const token = createToken(user);

        return res.json({
            success: true,
            message: "Tizimga muvaffaqiyatli kirdingiz",
            token,
            user: {
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("LOGIN ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Login vaqtida xatolik yuz berdi"
        });
    }
};

// CURRENT USER
exports.me = async (req, res) => {
    try {
        const [users] = await pool.execute(
            `SELECT id, full_name, email, role, is_active, created_at
             FROM users
             WHERE id = ?
             LIMIT 1`,
            [req.user.id]
        );

        if (users.length === 0 || !users[0].is_active) {
            return res.status(404).json({
                success: false,
                message: "Foydalanuvchi topilmadi"
            });
        }

        return res.json({
            success: true,
            user: users[0]
        });

    } catch (error) {
        console.error("PROFILE ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Profilni olishda xatolik"
        });
    }
};
