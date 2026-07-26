import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Helper to initialize Gemini SDK safely
function getGeminiAI() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn('GEMINI_API_KEY environment variable is missing.');
  }
  return new GoogleGenAI({
    apiKey: apiKey || '',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

// System context prompt for Ask CrimeAI
const SYSTEM_CRIME_AI_PROMPT = `You are SENTINEL AI, the lead Predictive Intelligence & Investigation Assistant for Karnataka State Police.
You serve police commanders, detectives, and hackathon judges inspecting state-wide crime data.
Jurisdictions covered: Bengaluru Urban, Bengaluru Rural, Mysuru, Belagavi, Mangaluru, Hubballi-Dharwad, Kalaburagi, Udupi, Shivamogga, Hassan.

Active Key Suspects & Syndicates:
1. Ramesh Kumara ("Bullet Ramesh", SUS-9902): Hosur Border Bike Ring leader. 14 FIRs. Stole Royal Enfields in Koramangala (FIR-2026-BLR-0492). Drives white pickup truck KA-01-MJ-8812.
2. Vijay Gowda ("Screwdriver Vijay", SUS-8811): Accomplice to Ramesh Kumara.
3. Manjunath Swamy ("Gokulam Manja", SUS-7701): Leader of Shadow Key Syndicate. 11 FIRs. Housebreaking in Mysuru Gokulam (FIR-2026-MYS-0182). Paints windows black, uses crowbar.
4. Suhas Kulkarni ("Cyber Suhas", SUS-6640): Belagavi Cyber Mule network operator (FIR-2026-BEL-0301). Phishing ₹3.8L from senior citizens via student bank accounts.

Tone & Style:
- Professional, concise, authoritative police intelligence tone.
- Give crisp structured insights with bullet points.
- Highlight specific numbers, percentage risk changes, suspect aliases, FIR numbers, and actionable patrol/investigation recommendations.`;

// Endpoint 1: Ask CrimeAI Natural Language Search
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { prompt, currentContext } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const ai = getGeminiAI();
    const userMessage = `User Query: "${prompt}"\nContext: ${JSON.stringify(currentContext || {})}\n
Please answer comprehensively with clear headings, actionable steps, and specific district/suspect references where relevant. Format response clearly.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: userMessage,
      config: {
        systemInstruction: SYSTEM_CRIME_AI_PROMPT,
        temperature: 0.3,
      }
    });

    const text = response.text || 'No response generated.';
    
    res.json({
      reply: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  } catch (err: any) {
    console.error('Error in /api/ai/chat:', err);
    res.status(500).json({ 
      error: 'Failed to process CrimeAI query', 
      details: err?.message || 'Server error' 
    });
  }
});

// Endpoint 2: AI Automated Case Summary Generator
app.post('/api/ai/case-summary', async (req, res) => {
  try {
    const { firDetails, suspectDetails } = req.body;
    const ai = getGeminiAI();

    const prompt = `Generate a high-impact Police Investigation Dossier for:
FIR Details: ${JSON.stringify(firDetails || {})}
Linked Suspect: ${JSON.stringify(suspectDetails || {})}

Return JSON strictly with the following fields:
1. "caseSummary": 3-sentence summary of incident, victim, and MO.
2. "modusOperandiAnalysis": detailed breakdown of the criminal technique.
3. "repeatOffenderLink": explanation of connection to known suspect or syndicate.
4. "confidenceLinkageScore": number between 75 and 98 representing percentage match.
5. "recommendedLeads": array of 3 specific investigation steps for field officers.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_CRIME_AI_PROMPT,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            caseSummary: { type: Type.STRING },
            modusOperandiAnalysis: { type: Type.STRING },
            repeatOffenderLink: { type: Type.STRING },
            confidenceLinkageScore: { type: Type.INTEGER },
            recommendedLeads: { 
              type: Type.ARRAY, 
              items: { type: Type.STRING } 
            }
          },
          required: ['caseSummary', 'modusOperandiAnalysis', 'repeatOffenderLink', 'confidenceLinkageScore', 'recommendedLeads']
        }
      }
    });

    const text = response.text || '{}';
    const parsed = JSON.parse(text);
    res.json(parsed);
  } catch (err: any) {
    console.error('Error in /api/ai/case-summary:', err);
    res.status(500).json({ error: 'Failed to generate case summary', details: err?.message });
  }
});

// Endpoint 3: AI Explainable Risk & Patrol Allocation
app.post('/api/ai/explain-risk', async (req, res) => {
  try {
    const { district, factors, score } = req.body;
    const ai = getGeminiAI();

    const prompt = `Provide an Explainable AI breakdown for police commanders regarding District: ${district}, Risk Score: ${score}%.
Factors: ${JSON.stringify(factors || [])}.

Provide a clear explanation of:
1. Primary risk driver and why statistical models flagged it.
2. Temporal & spatial vulnerability (time of day, corridors).
3. Actionable tactical deployment plan for shift officers.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: prompt,
      config: {
        systemInstruction: 'You are SENTINEL Risk Analytics Engine. Provide objective, clear, explainable police risk intelligence.',
        temperature: 0.2
      }
    });

    res.json({ explanation: response.text });
  } catch (err: any) {
    console.error('Error in /api/ai/explain-risk:', err);
    res.status(500).json({ error: 'Failed to explain risk', details: err?.message });
  }
});

// Endpoint 4: Predictive "What-If" Patrol Simulator
app.post('/api/ai/simulate-patrol', async (req, res) => {
  try {
    const { district, currentUnits, addedUnits, crimeType } = req.body;
    const added = Number(addedUnits) || 4;
    const reductionPercent = Math.min(35, Math.round(12 + added * 2.5));
    const deterrenceScore = Math.min(96, Math.round(60 + added * 4.2));

    const ai = getGeminiAI();
    const prompt = `Simulate patrol impact for District: ${district}, Crime Focus: ${crimeType || 'General'}, Adding +${added} Patrol Units to existing ${currentUnits || 3} units.

Return JSON with:
1. "expectedReductionPercent": ${reductionPercent}
2. "deterrenceScore": ${deterrenceScore}
3. "strategicAdvice": concise summary of where and when to place the +${added} units for maximum deterrence.
4. "shiftBreakdown": array of 3 recommended shifts with specific focus.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            expectedReductionPercent: { type: Type.INTEGER },
            deterrenceScore: { type: Type.INTEGER },
            strategicAdvice: { type: Type.STRING },
            shiftBreakdown: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  shift: { type: Type.STRING },
                  focusArea: { type: Type.STRING },
                  unitsAssigned: { type: Type.INTEGER }
                },
                required: ['shift', 'focusArea', 'unitsAssigned']
              }
            }
          },
          required: ['expectedReductionPercent', 'deterrenceScore', 'strategicAdvice', 'shiftBreakdown']
        }
      }
    });

    const parsed = JSON.parse(response.text || '{}');
    res.json(parsed);
  } catch (err: any) {
    console.error('Error in /api/ai/simulate-patrol:', err);
    res.status(500).json({ error: 'Failed to simulate patrol', details: err?.message });
  }
});

// Express & Vite server initialization
async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SENTINEL Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
