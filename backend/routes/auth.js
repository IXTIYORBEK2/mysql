
const express = require("express");
const { body, validationResult } = require("express-validator");

const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    register,
    login,
    me
} = require("../controllers/authController");

const validate = (req, res, next) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: "Ma'lumotlar noto'g'ri",
            errors: errors.array().map(error => ({
                field: error.path,
                message: error.msg
            }))
        });
    }

    next();
};

const validateRegister = [
    body("full_name")
        .trim()
        .isLength({ min: 2, max: 150 })
        .withMessage("Ism 2-150 belgi bo'lishi kerak"),

    body("email")
        .isEmail()
        .withMessage("Email noto'g'ri")
        .normalizeEmail(),

    body("password")
        .isString()
        .isLength({ min: 8, max: 72 })
        .withMessage("Parol 8-72 belgi bo'lishi kerak"),

    validate
];

const validateLogin = [
    body("email")
        .isEmail()
        .withMessage("Email noto'g'ri")
        .normalizeEmail(),

    body("password")
        .isString()
        .notEmpty()
        .withMessage("Parol kiritilishi shart"),

    validate
];

router.post("/register", validateRegister, register);
router.post("/login", validateLogin, login);
router.get("/me", authMiddleware, me);

module.exports = router;
