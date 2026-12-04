import { Router } from "express";
import {
  sendMessage,
  getConversations,
  getMessages,
  deleteConversation,
} from "../controllers/chatController.js";
import { chatLimiter, chatConcurrency } from "../middleware/loadProtection.js";

const router = Router();

router.post("/send-message", chatLimiter, chatConcurrency, sendMessage);
router.get("/conversations", getConversations);
router.get("/conversations/:id/messages", getMessages);
router.delete("/conversations/:id", deleteConversation);

export default router;
