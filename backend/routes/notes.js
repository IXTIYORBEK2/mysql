
const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");

const {
    getAllNotes,
    createNote,
    updateNote,
    deleteNote
} = require("../controllers/notesController");

const validateNote = require("../middleware/validateNote");

// Barcha Notes API uchun login talab qilinadi
router.use(authMiddleware);

router.get("/", getAllNotes);
router.post("/", validateNote, createNote);
router.put("/:id", validateNote, updateNote);
router.delete("/:id", deleteNote);

module.exports = router;
