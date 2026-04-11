const express = require('express');
const cors = require('cors');
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const safetyRoutes = require('./src/routes/safety');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/status', (req, res) => {
    res.json({ message: "SafeRoute Crime API is live" });
});

app.use('/', safetyRoutes);

const PORT = process.env.CRIME_PORT || 5000;
app.listen(PORT, () => {
    console.log(`Crime API server running on port ${PORT}`);
});
