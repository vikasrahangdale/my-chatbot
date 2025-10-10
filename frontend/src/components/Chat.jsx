import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import toast, { Toaster } from "react-hot-toast";

export default function Chat() {
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [token, setToken] = useState(null);
  const [user, setUser] = useState({ username: "Guest", email: "guest@example.com" });

  const API_BASE = "http://localhost:5000/user";
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  const selectedConversationRef = useRef(selectedConversation);
  useEffect(() => {
    selectedConversationRef.current = selectedConversation;
  }, [selectedConversation]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [newMessage]);

  useEffect(() => {
    const savedToken = localStorage.getItem("token");
    const savedUsername = localStorage.getItem("username");
    const savedEmail = localStorage.getItem("email");

    if (savedToken) setToken(savedToken);
    setUser({
      username: savedUsername || "Guest",
      email: savedEmail || "guest@example.com",
    });
  }, []);

  useEffect(() => {
    if (!token) return;

    const loadConversations = async () => {
      try {
        setLoading(true);
        const res = await axios.get(`${API_BASE}/conversations`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        const data = res.data;
        if (data.success) {
          const normalized = data.data.conversations.map((c) => ({
            ...c,
            _id: c._id || c.id,
          }));
          setConversations(normalized);

          if (normalized.length > 0 && !selectedConversation) {
            setSelectedConversation(normalized[0]);
          }
        } else {
          toast.error(data.error || "Failed to load conversations");
        }
      } catch (err) {
        console.error("Failed to load conversations:", err);
        toast.error("Failed to load conversations");
      } finally {
        setLoading(false);
      }
    };

    loadConversations();
  }, [token]);

  useEffect(() => {
    if (!selectedConversation || !token) return;

    const loadMessages = async () => {
      try {
        setLoading(true);
        const convId = selectedConversation._id || selectedConversation.id;
        const res = await axios.get(
          `${API_BASE}/conversations/${convId}/messages`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const data = res.data;
        if (data.success) {
          setMessages(data.data.messages || []);
        } else {
          toast.error(data.error || "Failed to load messages");
        }
      } catch (err) {
        console.error("Failed to load messages:", err);
        toast.error("Failed to load messages");
      } finally {
        setLoading(false);
        scrollToBottom();
      }
    };

    loadMessages();
  }, [selectedConversation, token]);

  const createNewConversation = async () => {
    if (!token) {
      toast.error("User not authenticated. Please login.");
      return null;
    }

    try {
      setLoading(true);
      const res = await axios.post(
        `${API_BASE}/conversations`,
        { title: "New Chat" },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        const raw = res.data.data.conversation;
        const newConv = { ...raw, _id: raw._id || raw.id };

        setConversations((prev) => [...prev, newConv]);
        setSelectedConversation(newConv);
        setMessages([]);
        toast.success("New chat created");

        return newConv;
      } else {
        toast.error(res.data.error || "Failed to create conversation");
        return null;
      }
    } catch (err) {
      console.error("Failed to create conversation:", err);
      toast.error("Failed to create conversation");
      return null;
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async () => {
    if (!newMessage.trim()) {
      toast.error("Please enter a message");
      return;
    }

    if (!token) {
      toast.error("User not authenticated. Please login again.");
      return;
    }

    let conv = selectedConversationRef.current;
    if (!conv || !conv._id) {
      const created = await createNewConversation();
      if (!created) {
        toast.error("Unable to create conversation");
        return;
      }
      conv = created;
    }

    const conversationId = conv._id || conv.id;

    const userMsg = {
      role: "user",
      content: newMessage,
      _id: `temp-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setNewMessage("");
    setSending(true);

    try {
      const res = await axios.post(
        `${API_BASE}/chat`,
        {
          conversationId,
          message: userMsg.content,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      const data = res.data;
      if (data.success) {
        const userMessage = data.data.userMessage;
        const assistantMessage = data.data.assistantMessage;

        setMessages((prev) =>
          prev
            .filter((msg) => !msg._id.startsWith("temp-"))
            .concat([
              { ...userMessage, _id: userMessage.id || userMessage._id },
              { ...assistantMessage, _id: assistantMessage.id || assistantMessage._id },
            ])
        );

        setConversations((prev) =>
          prev.map((c) =>
            c._id === conversationId ? { ...c, messageCount: (c.messageCount || 0) + 2 } : c
          )
        );
      } else {
        throw new Error(data.error || "Failed to send message");
      }
    } catch (err) {
      console.error("Error sending message:", err);
      toast.error("Failed to send message");
      setMessages((prev) => prev.filter((m) => !m._id.startsWith("temp-")));
    } finally {
      setSending(false);
      scrollToBottom();
    }
  };

  const formatContent = (content) => {
    if (!content) return "";

    const codeBlockRegex = /```(\w+)?\s*([\s\S]*?)```/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = codeBlockRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: "text", content: content.slice(lastIndex, match.index) });
      }

      const language = match[1] || "text";
      const code = match[2].trim();
      parts.push({ type: "code", language, content: code });

      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < content.length) {
      parts.push({ type: "text", content: content.slice(lastIndex) });
    }

    return parts.length > 0 ? parts : [{ type: "text", content }];
  };

  const renderContent = (content) => {
    const parts = formatContent(content);

    return parts.map((part, index) => {
      if (part.type === "code") {
        return (
          <div key={index} className="my-3 rounded-lg overflow-hidden border border-gray-200">
            <div className="flex justify-between items-center bg-gray-800 px-4 py-2 text-xs text-white">
              <span className="font-medium">{part.language}</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(part.content);
                  toast.success("Code copied to clipboard");
                }}
                className="bg-gray-600 hover:bg-gray-700 px-2 py-1 rounded text-xs transition-colors"
              >
                Copy Code
              </button>
            </div>
            <SyntaxHighlighter
              language={part.language}
              style={oneDark}
              customStyle={{ margin: 0, borderRadius: 0, fontSize: "0.875rem" }}
              wrapLongLines
            >
              {part.content}
            </SyntaxHighlighter>
          </div>
        );
      } else {
        const textContent = part.content;
        
        const inlineCodeRegex = /`([^`]+)`/g;
        const textParts = [];
        let textLastIndex = 0;
        let codeMatch;

        while ((codeMatch = inlineCodeRegex.exec(textContent)) !== null) {
          if (codeMatch.index > textLastIndex) {
            textParts.push({
              type: "plain",
              content: textContent.slice(textLastIndex, codeMatch.index)
            });
          }

          textParts.push({
            type: "inlineCode",
            content: codeMatch[1]
          });

          textLastIndex = codeMatch.index + codeMatch[0].length;
        }

        if (textLastIndex < textContent.length) {
          textParts.push({
            type: "plain", 
            content: textContent.slice(textLastIndex)
          });
        }

        return (
          <div key={index} className="p-2 whitespace-pre-wrap leading-relaxed">
            {textParts.length > 0 ? (
              textParts.map((textPart, textIndex) =>
                textPart.type === "inlineCode" ? (
                  <code
                    key={textIndex}
                    className="bg-gray-100 text-red-600 px-1 py-0.5 rounded text-sm font-mono"
                  >
                    {textPart.content}
                  </code>
                ) : (
                  <span key={textIndex}>{textPart.content}</span>
                )
              )
            ) : (
              <span>{textContent}</span>
            )}
          </div>
        );
      }
    });
  };

  const logout = () => {
    localStorage.clear();
    window.location.href = "/";
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: date.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
    });
  };

  return (
    <div className="flex h-screen bg-gray-50">
      <Toaster position="top-right" toastOptions={{ duration: 4000 }} />

      <div
        className={`flex flex-col bg-white border-r border-gray-200 transition-all duration-300 ${
          sidebarOpen ? "w-80" : "w-0 overflow-hidden"
        }`}
      >
        <div className="p-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <button
              className="flex-1 bg-green-600 cursor-pointer hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium flex items-center justify-center gap-2 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
              onClick={createNewConversation}
              disabled={loading}
            >
              <span>+</span> New Chat
            </button>
            <button
              className="p-2 border corsor-pointer border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              onClick={() => setSidebarOpen(!sidebarOpen)}
            >
              {sidebarOpen ? "←" : "→"}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {conversations.map((conversation) => (
            <div
              key={conversation._id}
              className={`p-3 rounded-lg cursor-pointer mb-1 ${
                selectedConversation?._id === conversation._id
                  ? "bg-green-50 border border-green-200"
                  : "hover:bg-gray-50"
              }`}
              onClick={() => setSelectedConversation(conversation)}
            >
              <div className="font-medium text-gray-900 text-sm truncate">{conversation.title}</div>
              <div className="text-xs text-gray-500 mt-1">
                {conversation.messageCount || 0} messages • {formatDate(conversation.createdAt)}
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-gray-200">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-8 h-8 bg-green-600 rounded-full flex items-center justify-center text-white font-semibold text-sm">
              {user.username.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="font-medium text-gray-900 text-sm">{user.username}</div>
              <div className="text-xs text-gray-500 truncate">{user.email}</div>
            </div>
          </div>
          <button
            className="w-full border cursor-pointer border-gray-300 rounded-lg px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            onClick={logout}
          >
            Logout
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col">
        {selectedConversation ? (
          <>
            <div className="bg-white border-b border-gray-200 px-6 py-4">
              <h2 className="text-lg font-semibold">{selectedConversation.title}</h2>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {messages.map((msg) => (
                <div key={msg._id} className={`mb-4 flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-4xl px-4 py-2 rounded-2xl ${msg.role === "user" ? "bg-green-600 text-white rounded-br-none" : "bg-white border border-gray-200 rounded-bl-none shadow-sm"}`}>
                    {renderContent(msg.content)}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex gap-2 items-center">
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0.2s" }}></div>
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0.4s" }}></div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="p-4  bg-white">
              <div className="flex gap-3 items-end border border-gray-300 rounded-lg p-3">
                <textarea
                  ref={textareaRef}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Type your message..."
                  className="flex-1 resize-none border-none outline-none"
                  rows="1"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                />
                <button
                  onClick={sendMessage}
                  disabled={!newMessage.trim() || sending}
                  className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg"
                >
                  Send
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <h1 className="text-2xl font-semibold mb-2">Welcome to AI Chat</h1>
              <p className="text-gray-600 mb-4">Start a new conversation</p>
              <button
                onClick={createNewConversation}
                disabled={loading}
                className="bg-green-600 cursor-pointer text-white px-6 py-2 rounded-lg hover:bg-green-700"
              >
                New Chat
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}