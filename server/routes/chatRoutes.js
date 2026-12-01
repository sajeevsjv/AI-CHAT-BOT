import { Router } from "express";
import {
  sendMessage,
  getConversations,
  getMessages,
  deleteConversation,
} from "../controllers/chatController.js";
import requireClientId from "../middleware/clientId.js";

const router = Router();

router.use(requireClientId);

router.post("/send-message", sendMessage);
router.get("/conversations", getConversations);
router.get("/conversations/:id/messages", getMessages);
router.delete("/conversations/:id", deleteConversation);

export default router;
