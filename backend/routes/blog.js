const express = require("express");
const Blog = require("../models/Blog");
const BlogCategory = require("../models/BlogCategory");

const router = express.Router();

// GET all blogs with pagination and filtering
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
    const blogs = await Blog.find(filter)
      .populate('category', 'name')
      .populate('author', 'name email') // Adjust fields based on your User model
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    // Get total count for pagination
    const total = await Blog.countDocuments(filter);
    
    // Calculate pagination info
    const totalPages = Math.ceil(total / parseInt(limit));
    const hasNextPage = parseInt(page) < totalPages;
    const hasPrevPage = parseInt(page) > 1;

    res.status(200).json({
      blogs,
      pagination: {
        currentPage: parseInt(page),
        totalPages,
        totalBlogs: total,
        hasNextPage,
        hasPrevPage,
        limit: parseInt(limit)
      }
    });
  } catch (err) {
    console.error('Error fetching blogs:', err);
    res.status(500).json({ message: "Error retrieving blogs" });
  }
});

// GET single blog by ID
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const blog = await Blog.findById(id)
      .populate('category', 'name')
      .populate('author', 'name email');

    if (!blog) {
      return res.status(404).json({ message: "Blog post not found" });
    }

    // Increment view count
    await Blog.findByIdAndUpdate(id, { $inc: { views: 1 } });

    res.status(200).json({ data: blog });
  } catch (err) {
    console.error('Error fetching blog:', err);
    
    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid blog ID format" });
    }
    
    res.status(500).json({ message: "Error retrieving blog post" });
  }
});

// GET blog by slug
router.get("/slug/:slug", async (req, res) => {
  try {
    const { slug } = req.params;
    
    const blog = await Blog.findOne({ slug })
      .populate('category', 'name')
      .populate('author', 'name email');

    if (!blog) {
      return res.status(404).json({ message: "Blog post not found" });
    }

    // Increment view count
    await Blog.findOneAndUpdate({ slug }, { $inc: { views: 1 } });

    res.status(200).json({ data: blog });
  } catch (err) {
    console.error('Error fetching blog by slug:', err);
    res.status(500).json({ message: "Error retrieving blog post" });
  }
});

// POST create new blog
router.post("/", async (req, res) => {
  try {
    const { title, content, category, tags, featured, status } = req.body;

    // Validation
    if (!title || !title.trim()) {
      return res.status(400).json({ message: "Blog title is required" });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ message: "Blog content is required" });
    }

    if (!category) {
      return res.status(400).json({ message: "Blog category is required" });
    }

    // Verify category exists
    const categoryExists = await BlogCategory.findById(category);
    if (!categoryExists) {
      return res.status(400).json({ message: "Invalid blog category" });
    }

    // Create blog object
    const blogData = {
      title: title.trim(),
      content: content.trim(),
      category,
      status: status || 'published'
    };

    // Add optional fields
    if (tags && Array.isArray(tags)) {
      blogData.tags = tags.filter(tag => tag.trim()).map(tag => tag.trim());
    }
    
    if (typeof featured === 'boolean') {
      blogData.featured = featured;
    }

    // Add author if available (uncomment if you have user authentication)
    // if (req.user) {
    //   blogData.author = req.user.id;
    // }

    const newBlog = new Blog(blogData);
    await newBlog.save();

    // Populate the saved blog before returning
    await newBlog.populate('category', 'name');
    // await newBlog.populate('author', 'name email');

    res.status(201).json({ 
      message: "Blog post created successfully", 
      blog: newBlog 
    });
  } catch (err) {
    console.error('Error creating blog:', err);

    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message);
      return res.status(400).json({ message: messages });
    }

    if (err.code === 11000) {
      return res.status(400).json({ message: "Blog with this slug already exists" });
    }

    res.status(500).json({ message: "Error creating blog post" });
  }
});

// PUT update blog
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, category, tags, featured, status } = req.body;

    // Check if blog exists
    const blog = await Blog.findById(id);
    if (!blog) {
      return res.status(404).json({ message: "Blog post not found" });
    }

    // Validation
    if (!title || !title.trim()) {
      return res.status(400).json({ message: "Blog title is required" });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({ message: "Blog content is required" });
    }

    if (!category) {
      return res.status(400).json({ message: "Blog category is required" });
    }

    // Verify category exists
    const categoryExists = await BlogCategory.findById(category);
    if (!categoryExists) {
      return res.status(400).json({ message: "Invalid blog category" });
    }

    // Update blog fields
    blog.title = title.trim();
    blog.content = content.trim();
    blog.category = category;

    // Handle optional fields
    if (tags && Array.isArray(tags)) {
      blog.tags = tags.filter(tag => tag.trim()).map(tag => tag.trim());
    }
    
    if (typeof featured === 'boolean') {
      blog.featured = featured;
    }

    if (status && ['draft', 'published', 'archived'].includes(status)) {
      blog.status = status;
    }

    // Generate new slug if title changed
    if (blog.isModified('title')) {
      blog.slug = blog.title
        .toLowerCase()
        .replace(/[^a-zA-Z0-9]/g, '-')
        .replace(/--+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 100);
    }

    await blog.save();

    // Populate before returning
    await blog.populate('category', 'name');
    // await blog.populate('author', 'name email');

    res.status(200).json({ 
      message: "Blog post updated successfully", 
      blog 
    });
  } catch (err) {
    console.error('Error updating blog:', err);

    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message);
      return res.status(400).json({ message: messages });
    }

    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid blog ID format" });
    }

    if (err.code === 11000) {
      return res.status(400).json({ message: "Blog with this slug already exists" });
    }

    res.status(500).json({ message: "Error updating blog post" });
  }
});

// DELETE blog
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const blog = await Blog.findById(id);
    if (!blog) {
      return res.status(404).json({ message: "Blog post not found" });
    }

    await Blog.findByIdAndDelete(id);
    res.status(200).json({ message: "Blog post deleted successfully" });
  } catch (err) {
    console.error('Error deleting blog:', err);
    
    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid blog ID format" });
    }
    
    res.status(500).json({ message: "Error deleting blog post" });
  }
});

// GET blogs by category
router.get("/category/:categoryId", async (req, res) => {
  try {
    const { categoryId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    // Verify category exists
    const category = await BlogCategory.findById(categoryId);
    if (!category) {
      return res.status(404).json({ message: "Category not found" });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const blogs = await Blog.find({ 
      category: categoryId, 
      status: 'published' 
    })
      .populate('category', 'name')
      .populate('author', 'name email')
      .sort({ publishedAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    const total = await Blog.countDocuments({ 
      category: categoryId, 
      status: 'published' 
    });

    res.status(200).json({
      blogs,
      category: category.name,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / parseInt(limit)),
        totalBlogs: total,
        limit: parseInt(limit)
      }
    });
  } catch (err) {
    console.error('Error fetching blogs by category:', err);
    
    if (err.name === 'CastError') {
      return res.status(400).json({ message: "Invalid category ID format" });
    }
    
    res.status(500).json({ message: "Error retrieving blogs for category" });
  }
});

// GET featured blogs
router.get("/featured/posts", async (req, res) => {
  try {
    const { limit = 5 } = req.query;

    const blogs = await Blog.find({ 
      featured: true, 
      status: 'published' 
    })
      .populate('category', 'name')
      .populate('author', 'name email')
      .sort({ publishedAt: -1 })
      .limit(parseInt(limit))
      .lean();

    res.status(200).json(blogs);
  } catch (err) {
    console.error('Error fetching featured blogs:', err);
    res.status(500).json({ message: "Error retrieving featured blogs" });
  }
});

module.exports = router;