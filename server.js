const express = require("express");
const cors = require("cors");
const OpenAI = require("openai");
const { createClient } = require("@supabase/supabase-js");

const app = express();

app.use(cors());
app.use(express.json());

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

app.get("/", (req, res) => {
  res.json({ status: "BAZASCORE AI Backend is running" });
});

app.post("/analyze-match", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.replace("Bearer ", "");

    if (!token) {
      return res.status(401).json({ error: "Huna ruhusa" });
    }

    const { data: userData, error: userError } =
      await supabase.auth.getUser(token);

    if (userError || !userData.user) {
      return res.status(401).json({ error: "Login inahitajika" });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", userData.user.id)
      .single();

    if (profileError || !profile || profile.is_admin !== true) {
      return res.status(403).json({ error: "Huna ruhusa ya admin" });
    }

    const { match_id } = req.body;

    if (!match_id) {
      return res.status(400).json({ error: "Match ID inahitajika" });
    }

    const { data: match, error: matchError } = await supabase
      .from("matches")
      .select("id, competition, home_team, away_team, kickoff_at")
      .eq("id", match_id)
      .single();

    if (matchError || !match) {
      return res.status(404).json({ error: "Mechi haijapatikana" });
    }

    const prompt = `
Chambua mechi hii ya mpira wa miguu:

Mashindano: ${match.competition}
Nyumbani: ${match.home_team}
Ugenini: ${match.away_team}
Tarehe: ${match.kickoff_at}

Toa uchambuzi kwa masoko manne:
1. 1X2
2. Over/Under Goals
3. BTTS
4. Correct Score

Rudisha JSON pekee katika muundo huu:
{
  "summary": "Muhtasari wa uchambuzi kwa Kiswahili",
  "tips": [
    {
      "market": "1X2",
      "selection": "Chaguo",
      "odds": 1.50,
      "analysis": "Sababu"
    },
    {
      "market": "Over/Under Goals",
      "selection": "Over 2.5 au Under 2.5",
      "odds": 1.50,
      "analysis": "Sababu"
    },
    {
      "market": "BTTS",
      "selection": "Yes au No",
      "odds": 1.50,
      "analysis": "Sababu"
    },
    {
      "market": "Correct Score",
      "selection": "1-0",
      "odds": 1.50,
      "analysis": "Sababu"
    }
  ]
}

Odds ziwe makadirio ya AI, si odds halisi za kampuni za betting.
Usibuni taarifa za majeruhi, takwimu au matokeo ya sasa ambazo hujapewa.
Eleza pale ambapo taarifa hazitoshi.
Hakuna utabiri uliohakikishwa.
`;

    const response = await openai.responses.create({
      model: "gpt-6.3-astra",
      input: prompt
    });

    const result = JSON.parse(response.output_text);

    res.json({
      success: true,
      match: match,
      analysis: result
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: "Uchambuzi umeshindwa. Jaribu tena."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("BAZASCORE AI Backend imeanza");
});
