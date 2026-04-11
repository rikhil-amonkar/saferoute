const express = require('express');
const cors = require('cors');
require('dotenv').config();

const safetyRoutes = require('\\Users\\thath\\Desktop\\Drexel Hackathon\\codefest-2026-april\\backend\\crime\\src\\routes\\safety.js');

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
