const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const { Groq } = require('groq-sdk');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(bodyParser.json());

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// Load memory safely
let memory = {};
const memoryPath = path.join(__dirname, 'memory.json');
if (fs.existsSync(memoryPath)) {
    try {
        const raw = fs.readFileSync(memoryPath, 'utf-8');
        memory = raw ? JSON.parse(raw) : {};
    } catch (err) {
        console.error("Failed to read memory.json. Using empty memory.");
        memory = {};
    }
}

// Save memory helper
function saveMemory() {
    fs.writeFileSync(memoryPath, JSON.stringify(memory, null, 2));
}

// Chat endpoint
app.post('/chat', async (req, res) => {
    const userMessage = req.body.message.trim();

    try {
        let botReply = "";

        // Check if commute time is known
        if (!memory.commuteTime) {
            // If message likely contains commute info, save it
            const commuteRegex = /commute.*?(\d+\s*(minutes|mins|hours|hr))/i;
            const match = userMessage.match(commuteRegex);

            if (match) {
                memory.commuteTime = match[1];
                saveMemory();
                botReply = `Got it! I will remember that your commute time is "${memory.commuteTime}".`;
            } else {
                botReply = "Hi! What is your usual commute time?";
            }

            res.json({ reply: botReply });
            return;
        }

        // If memory exists, include it in AI prompt
        const prompt = `The user usually takes ${memory.commuteTime} for their commute. Respond naturally to: "${userMessage}"`;

        const chatCompletion = await groq.chat.completions.create({
            model: "openai/gpt-oss-120b",
            messages: [{ role: "user", content: prompt }],
            temperature: 1,
            max_completion_tokens: 8192,
            top_p: 1,
            stream: true,
            reasoning_effort: "medium"
        });

        for await (const chunk of chatCompletion) {
            botReply += chunk.choices[0]?.delta?.content || '';
        }

        res.json({ reply: botReply });

    } catch (error) {
        console.error(error);
        res.json({ reply: "Bot is offline or error occurred." });
    }
});

// Serve frontend
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
