const mongoose = require("mongoose");

const blogSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Blog title is required"],
      trim: true,
      maxlength: [200, "Title cannot exceed 200 characters"]
    },
    content: {
      type: String,
      required: [true, "Blog content is required"],
      trim: true
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BlogCategory",
      required: [true, "Blog category is required"]
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User", // Assuming you have a User model
      // Remove required if you don't have user authentication yet
      // required: [true, "Author is required"]
    },
    slug: {
      type: String,
      unique: true,
      sparse: true // Allows multiple null values
    },
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "published"
    },
    views: {
      type: Number,
      default: 0
    },
    tags: [{
      type: String,
      trim: true
    }],
    featured: {
      type: Boolean,
      default: false
    },
    publishedAt: {
      type: Date,
      default: Date.now
    }
  },
  { 
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Create slug from title before saving
blogSchema.pre('save', function(next) {
  if (this.isModified('title') && !this.slug) {
    this.slug = this.title
      .toLowerCase()
      .replace(/[^a-zA-Z0-9]/g, '-')
      .replace(/--+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 100);
  }
  next();
});

// Virtual for excerpt (first 150 characters of content)
blogSchema.virtual('excerpt').get(function() {
  return this.content.substring(0, 150) + (this.content.length > 150 ? '...' : '');
});

// Virtual for reading time (assuming 200 words per minute)
blogSchema.virtual('readingTime').get(function() {
  const wordsPerMinute = 200;
  const wordCount = this.content.split(/\s+/).length;
  const readingTime = Math.ceil(wordCount / wordsPerMinute);
  return readingTime;
});

// Index for better performance
blogSchema.index({ title: 'text', content: 'text' });
blogSchema.index({ category: 1 });
blogSchema.index({ publishedAt: -1 });
//blogSchema.index({ slug: 1 });

module.exports = mongoose.model("Blog", blogSchema);