const express = require("express");
const News = require("../models/News");
const NewsCategory = require("../models/NewsCategory");

const router = express.Router();

// GET all news with pagination and filtering
router.get("/", async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 10, 
      category, 
      status = 'published', 
      search,
      sortBy = 'publishedAt',
      sortOrder = 'desc'
    } = req.query;

    // Build filter object
    const filter = {};
    if (status) filter.status = status;
    if (category) filter.category = category;
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } }
      ];
    }

    // Calculate pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    // Sort object
    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    // Execute query with population
    const news = await News.find(filter)
      .populate('category', 'name')
      .populate('author', 'name email')
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    // Get total count for pagination
    const total = await News.countDocuments(filter);
    
    // Calculate pagination info
    const totalPages = Math.ceil(total / parseInt(limit));
    const hasNextPage = parseInt(page) < totalPages;
    const hasPrevPage = parseInt(page) > 1;

    res.status(200).json({
      news,
      pagination: {
        currentPage: parseInt(page),
        totalPages,
        totalNews: total,
        hasNextPage,
        hasPrevPage,
        limit: parseInt(limit)
      }
    });
  } catch (err) {
    console.error('Error fetching news:', err);
    res.status(500).json({ message: "Error retrieving news" });
  }
});

// GET single news by ID
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const newsItem = await News.findById(id)
      .populate('category', 'name')
      .populate('author', 'name email');

    if (!newsItem) {
      return res.status(404).json({ message: "News post not found" });
    }

    // Increment view count
    await News.findByIdAndUpdate(id, { $inc: { views: 1 } });

    res.status(200).json({ data: newsItem });
  } catch (err) {
    console.error('Error fetching news:', err);
    
    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid news ID format" });
    }
    
    res.status(500).json({ message: "Error retrieving news post" });
  }
});

// GET news by slug
router.get("/slug/:slug", async (req, res) => {
  try {
    const { slug } = req.params;
    
    const newsItem = await News.findOne({ slug })
      .populate('category', 'name')
      .populate('author', 'name email');

    if (!newsItem) {
      return res.status(404).json({ message: "News post not found" });
    }

    // Increment view count
    await News.findOneAndUpdate({ slug }, { $inc: { views: 1 } });

    res.status(200).json({ data: newsItem });
  } catch (err) {
    console.error('Error fetching news by slug:', err);
    res.status(500).json({ message: "Error retrieving news post" });
  }
});

// POST create new news
router.post("/", async (req, res) => {
  try {
    const { title, content, category, tags, featured, status, imageUrl, source } = req.body;

    // Validation
    if (!title || !title.trim()) {
      return res.status(400).json({ message: "News title is required" });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ message: "News content is required" });
    }

    if (!category) {
      return res.status(400).json({ message: "News category is required" });
    }

    // Verify category exists
    const categoryExists = await NewsCategory.findById(category);
    if (!categoryExists) {
      return res.status(400).json({ message: "Invalid news category" });
    }

    // Create news object
    const newsData = {
      title: title.trim(),
      content: content.trim(),
      category,
      status: status || 'published'
    };

    // Add optional fields
    if (tags && Array.isArray(tags)) {
      newsData.tags = tags.filter(tag => tag.trim()).map(tag => tag.trim());
    }
    
    if (typeof featured === 'boolean') {
      newsData.featured = featured;
    }
    
    if (imageUrl && imageUrl.trim()) {
      newsData.imageUrl = imageUrl.trim();
    }
    
    if (source && source.trim()) {
      newsData.source = source.trim();
    }

    const newNews = new News(newsData);
    await newNews.save();

    // Populate the saved news before returning
    await newNews.populate('category', 'name');

    res.status(201).json({ 
      message: "News post created successfully", 
      news: newNews 
    });
  } catch (err) {
    console.error('Error creating news:', err);

    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message);
      return res.status(400).json({ message: messages });
    }

    if (err.code === 11000) {
      return res.status(400).json({ message: "News with this slug already exists" });
    }

    res.status(500).json({ message: "Error creating news post" });
  }
});

// PUT update news
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, category, tags, featured, status, imageUrl, source } = req.body;

    // Check if news exists
    const newsItem = await News.findById(id);
    if (!newsItem) {
      return res.status(404).json({ message: "News post not found" });
    }

    // Validation
    if (!title || !title.trim()) {
      return res.status(400).json({ message: "News title is required" });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ message: "News content is required" });
    }

    if (!category) {
      return res.status(400).json({ message: "News category is required" });
    }

    // Verify category exists
    const categoryExists = await NewsCategory.findById(category);
    if (!categoryExists) {
      return res.status(400).json({ message: "Invalid news category" });
    }

    // Update news fields
    newsItem.title = title.trim();
    newsItem.content = content.trim();
    newsItem.category = category;

    // Handle optional fields
    if (tags && Array.isArray(tags)) {
      newsItem.tags = tags.filter(tag => tag.trim()).map(tag => tag.trim());
    }
    
    if (typeof featured === 'boolean') {
      newsItem.featured = featured;
    }

    if (status && ['draft', 'published', 'archived'].includes(status)) {
      newsItem.status = status;
    }
    
    if (imageUrl !== undefined) {
      newsItem.imageUrl = imageUrl ? imageUrl.trim() : '';
    }
    
    if (source !== undefined) {
      newsItem.source = source ? source.trim() : '';
    }

    // Generate new slug if title changed
    if (newsItem.isModified('title')) {
      newsItem.slug = newsItem.title
        .toLowerCase()
        .replace(/[^a-zA-Z0-9]/g, '-')
        .replace(/--+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 100);
    }

    await newsItem.save();

    // Populate before returning
    await newsItem.populate('category', 'name');

    res.status(200).json({ 
      message: "News post updated successfully", 
      news: newsItem 
    });
  } catch (err) {
    console.error('Error updating news:', err);

    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message);
      return res.status(400).json({ message: messages });
    }

    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid news ID format" });
    }

    if (err.code === 11000) {
      return res.status(400).json({ message: "News with this slug already exists" });
    }

    res.status(500).json({ message: "Error updating news post" });
  }
});

// DELETE news
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const newsItem = await News.findById(id);
    if (!newsItem) {
      return res.status(404).json({ message: "News post not found" });
    }

    await News.findByIdAndDelete(id);
    res.status(200).json({ message: "News post deleted successfully" });
  } catch (err) {
    console.error('Error deleting news:', err);
    
    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid news ID format" });
    }
    
    res.status(500).json({ message: "Error deleting news post" });
  }
});

// GET news by category
router.get("/category/:categoryId", async (req, res) => {
  try {
    const { categoryId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    // Verify category exists
    const category = await NewsCategory.findById(categoryId);
    if (!category) {
      return res.status(404).json({ message: "Category not found" });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const news = await News.find({ 
      category: categoryId, 
      status: 'published' 
    })
      .populate('category', 'name')
      .populate('author', 'name email')
      .sort({ publishedAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    const total = await News.countDocuments({ 
      category: categoryId, 
      status: 'published' 
    });

    res.status(200).json({
      news,
      category: category.name,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / parseInt(limit)),
        totalNews: total,
        limit: parseInt(limit)
      }
    });
  } catch (err) {
    console.error('Error fetching news by category:', err);
    
    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid category ID format" });
    }
    
    res.status(500).json({ message: "Error retrieving news for category" });
  }
});

// GET featured news
router.get("/featured/posts", async (req, res) => {
  try {
    const { limit = 5 } = req.query;

    const news = await News.find({ 
      featured: true, 
      status: 'published' 
    })
      .populate('category', 'name')
      .populate('author', 'name email')
      .sort({ publishedAt: -1 })
      .limit(parseInt(limit))
      .lean();

    res.status(200).json(news);
  } catch (err) {
    console.error('Error fetching featured news:', err);
    res.status(500).json({ message: "Error retrieving featured news" });
  }
});

module.exports = router;