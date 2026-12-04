require('dotenv').config();

const express = require('express');
const pool = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/', (req, res) => {
    res.send('Task Manager Backend is running!');
});

app.get('/db-health', async (req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({
            status: 'success',
            message: 'Database connected successfully'
        });
    } catch (error) {
        console.error(error.message);
        res.status(503).json({
            status: 'error',
            message: 'Database connection failed'
        });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});