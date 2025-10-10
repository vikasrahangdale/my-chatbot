const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const geminiService = require('../utils/gemini');
const { generateToken } = require('../middleware/auth');

class ChatController {
  // User registration
  async register(req, res) {
    try {
      const { username, email, password } = req.body;

      // Check if user exists
      const existingUser = await User.findOne({
        $or: [{ email }, { username }]
      });

      if (existingUser) {
        return res.status(400).json({
          success: false,
          error: 'User already exists with this email or username'
        });
      }

      // Create user
      const user = new User({
        username,
        email,
        password
      });

      await user.save();

      // Generate token
      const token = generateToken(user._id);

      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: {
          user: {
            id: user._id,
            username: user.username,
            email: user.email
          },
          token
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // User login
  async login(req, res) {
    try {
      const { email, password } = req.body;

      // Find user
      const user = await User.findOne({ email });
      if (!user) {
        return res.status(400).json({
          success: false,
          error: 'Invalid credentials'
        });
      }

      // Check password
      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        return res.status(400).json({
          success: false,
          error: 'Invalid credentials'
        });
      }

      // Generate token
      const token = generateToken(user._id);

   res.status(200).json({
    success: true,
    token,
    user: { id: user._id, email: user.email,username: user.username, },
  })
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Create new conversation
  async createConversation(req, res) {
    try {
      const { title = 'New Conversation' } = req.body;

      const conversation = new Conversation({
        userId: req.user._id,
        title
      });

      await conversation.save();

      // Add conversation to user's chat history
      await User.findByIdAndUpdate(
        req.user._id,
        { $push: { chatHistory: conversation._id } }
      );

      res.status(201).json({
        success: true,
        data: {
          conversation: {
            id: conversation._id,
            title: conversation.title,
            createdAt: conversation.createdAt
          }
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Send message to chatbot
  async sendMessage(req, res) {
    console.log("api is running 134")
    try {
      const { conversationId, message } = req.body;

      if (!message || message.trim().length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Message cannot be empty'
        });
      }

      // Find conversation and verify ownership
      const conversation = await Conversation.findOne({
        _id: conversationId,
        userId: req.user._id
      });

      if (!conversation) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found'
        });
      }

      // Get conversation history for context
      const previousMessages = await Message.find({
        conversationId: conversation._id
      }).sort({ createdAt: 1 }).limit(20); // Limit history to last 20 messages

      // Save user message
      const userMessage = new Message({
        conversationId: conversation._id,
        content: message,
        role: 'user'
      });
      await userMessage.save();

      // Add message to conversation
      conversation.messages.push(userMessage._id);
      await conversation.save();

      // Format history for Gemini
      const history = previousMessages.map(msg => ({
        role: msg.role,
        content: msg.content
      }));

      // Get response from Gemini
      const geminiResponse = await geminiService.sendMessage(
        conversationId,
        message,
        history
      );

      if (!geminiResponse.success) {
        return res.status(500).json({
          success: false,
          error: geminiResponse.error
        });
      }

      // Save assistant response
      const assistantMessage = new Message({
        conversationId: conversation._id,
        content: geminiResponse.message,
        role: 'assistant',
        tokens: geminiResponse.tokens
      });
      await assistantMessage.save();

      // Add assistant message to conversation
      conversation.messages.push(assistantMessage._id);
      await conversation.save();

      res.json({
        success: true,
        data: {
          userMessage: {
            id: userMessage._id,
            content: userMessage.content,
            role: userMessage.role,
            timestamp: userMessage.createdAt
          },
          assistantMessage: {
            id: assistantMessage._id,
            content: assistantMessage.content,
            role: assistantMessage.role,
            timestamp: assistantMessage.createdAt,
            tokens: assistantMessage.tokens
          },
          conversationId: conversation._id
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Get user conversations
  async getConversations(req, res) {
    try {
      const conversations = await Conversation.find({
        userId: req.user._id,
        isActive: true
      })
      .select('title messageCount createdAt updatedAt')
      .sort({ updatedAt: -1 });

      res.json({
        success: true,
        data: {
          conversations
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Get conversation messages
  async getConversationMessages(req, res) {
    try {
      const { conversationId } = req.params;

      const conversation = await Conversation.findOne({
        _id: conversationId,
        userId: req.user._id
      });

      if (!conversation) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found'
        });
      }

      const messages = await Message.find({
        conversationId: conversation._id
      })
      .select('content role createdAt')
      .sort({ createdAt: 1 });

      res.json({
        success: true,
        data: {
          conversation: {
            id: conversation._id,
            title: conversation.title
          },
          messages
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Delete conversation
  async deleteConversation(req, res) {
    try {
      const { conversationId } = req.params;

      const conversation = await Conversation.findOneAndUpdate(
        {
          _id: conversationId,
          userId: req.user._id
        },
        { isActive: false },
        { new: true }
      );

      if (!conversation) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found'
        });
      }

      // Clear Gemini session for this conversation
      geminiService.clearSession(conversationId);

      res.json({
        success: true,
        message: 'Conversation deleted successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Clear conversation (delete all messages)
  async clearConversation(req, res) {
    try {
      const { conversationId } = req.params;

      const conversation = await Conversation.findOne({
        _id: conversationId,
        userId: req.user._id
      });

      if (!conversation) {
        return res.status(404).json({
          success: false,
          error: 'Conversation not found'
        });
      }

      // Delete all messages in this conversation
      await Message.deleteMany({ conversationId: conversation._id });

      // Clear messages array in conversation
      conversation.messages = [];
      await conversation.save();

      // Clear Gemini session
      geminiService.clearSession(conversationId);

      res.json({
        success: true,
        message: 'Conversation cleared successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }
}

module.exports = new ChatController();