
import axios from "axios";

// Random ID that lets the server show this browser only its own chats.
// crypto.randomUUID needs https or localhost, so build a v4 UUID by hand elsewhere.
const newUuid = () =>
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)
  );

const getClientId = () => {
  try {
    let id = localStorage.getItem("clientId");
    if (!id) {
      id = newUuid();
      localStorage.setItem("clientId", id);
    }
    return id;
  } catch {
    // storage blocked (e.g. some private modes): chats last until the page is reloaded
    return (getClientId.fallback ??= newUuid());
  }
};

const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  timeout: 60000, // AI replies can take a while
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor
axiosInstance.interceptors.request.use(
  (config) => {
    config.headers["X-Client-Id"] = getClientId();

    let token = null;
    try {
      token = localStorage.getItem("authToken");
    } catch {
      // storage blocked
    }

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor
axiosInstance.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    if (error.response?.status === 401) {
      console.log("Unauthorized. Please login again.");
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;
