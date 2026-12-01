// There are no accounts yet, so each browser identifies itself with a random UUID it
// keeps in localStorage. Chats are only visible to the browser that created them.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const requireClientId = (req, res, next) => {
  const id = req.get("X-Client-Id");
  if (!id || !UUID.test(id)) {
    return res.status(400).json({ error: "Missing or invalid X-Client-Id header" });
  }
  req.clientId = id.toLowerCase();
  next();
};

export default requireClientId;
