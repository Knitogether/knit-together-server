const mongoose = require('mongoose');
require('dotenv').config();

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.DB_URI);
        console.log('MongoDB connected!');
    } catch (err) {
        console.error('MongoDB connection failed', err.code || err.name);
        setTimeout(connectDB, 30000);
    }
};

module.exports = connectDB;