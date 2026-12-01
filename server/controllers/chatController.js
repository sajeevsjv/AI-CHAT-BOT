import mongoose from "mongoose";
import Conversation from "../db/models/conversation.js";
import Message from "../db/models/message.js";
import { generateReply, DEFAULT_MODEL } from "../services/geminiService.js";
import { retrieveContext } from "../services/ragService.js";

const HISTORY_LIMIT = 30; // how many past messages are sent to the model as context
const MAX_MESSAGE_CHARS = 4000; // every message is resent to Gemini as history, so keep it bounded

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

// Chats belong to the browser that created them; others get a 404 as if they didn't exist
const ownedBy = (req, id) => ({ _id: id, clientId: req.clientId });

const makeTitle = (text) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 40 ? `${clean.slice(0, 40)}…` : clean;
};

// POST /api/chat/send-message   body: { message, conversationId? }
export const sendMessage = async (req, res) => {
  const { message: rawMessage, conversationId } = req.body ?? {};
  const message = typeof rawMessage === "string" ? rawMessage.trim() : "";

  if (!message) {
    return res.status(400).json({ error: "Message is required" });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return res
      .status(400)
      .json({ error: `Message is too long (max ${MAX_MESSAGE_CHARS} characters)` });
  }

  let conversation = null;
  let history = [];

  if (conversationId) {
    if (!isValidId(conversationId)) {
      return res.status(400).json({ error: "Invalid conversationId" });
    }
    conversation = await Conversation.findOne(ownedBy(req, conversationId));
    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found" });
    }
    const recent = await Message.find({ conversationId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(HISTORY_LIMIT)
      .lean();
    history = recent.reverse();
  }

  // Ask the model first, so nothing is saved if generation fails
  let reply;
  try {
    const chunks = await retrieveContext(history, message);
    reply = await generateReply(history, message, chunks, conversation?.model ?? DEFAULT_MODEL);
  } catch (err) {
    console.error("Reply error:", err);
    return res.status(502).json({ error: "Failed to generate AI response" });
  }

  if (!conversation) {
    conversation = await Conversation.create({
      title: makeTitle(message),
      model: DEFAULT_MODEL,
      clientId: req.clientId,
    });
  }

  const [userMessage, modelMessage] = await Message.insertMany([
    { conversationId: conversation._id, role: "user", content: message },
    { conversationId: conversation._id, role: "model", content: reply.answer, sources: reply.sources },
  ]);

  // bump updatedAt so the conversation moves to the top of the history list
  conversation.updatedAt = new Date();
  await conversation.save();

  const { clientId, ...conversationData } = conversation.toObject();
  res.status(201).json({ conversation: conversationData, userMessage, modelMessage });
};

// GET /api/chat/conversations
export const getConversations = async (req, res) => {
  const filter = { isActive: true, clientId: req.clientId };
  const conversations = await Conversation.find(filter)
    .sort({ updatedAt: -1 })
    .select("title model updatedAt createdAt")
    .lean();
  res.json({ conversations });
};

// GET /api/chat/conversations/:id/messages
export const getMessages = async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) return res.status(400).json({ error: "Invalid conversation id" });

  const conversation = await Conversation.findOne(ownedBy(req, id)).select("-clientId").lean();
  if (!conversation || !conversation.isActive) {
    return res.status(404).json({ error: "Conversation not found" });
  }

  const messages = await Message.find({ conversationId: id }).sort({ createdAt: 1, _id: 1 }).lean();
  res.json({ conversation, messages });
};

// DELETE /api/chat/conversations/:id
export const deleteConversation = async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) return res.status(400).json({ error: "Invalid conversation id" });

  const deleted = await Conversation.findOneAndDelete(ownedBy(req, id));
  if (!deleted) return res.status(404).json({ error: "Conversation not found" });

  await Message.deleteMany({ conversationId: id });
  res.json({ success: true });
};
