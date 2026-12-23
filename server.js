
const express = require("express");
const cors = require("cors");
const OpenAI = require("openai");
const { createClient } = require("@supabase/supabase-js");

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

app.get("/", (req, res) => {
  res.json({ status: "BAZASCORE AI Backend is running" });
});

app.post("/analyze-match", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");

    if (!token) {
      return res.status(401).json({
        error: "Login inahitajika"
      });
    }

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      }
    );

    const { data: userData, error: userError } =
      await supabase.auth.getUser(token);

    if (userError || !userData.user) {
      return res.status(401).json({
        error: "Akaunti haijathibitishwa"
      });
    }

    const { data: profile, error: profileError } =
      await supabase
        .from("profiles")
        .select("is_admin")
        .eq("id", userData.user.id)
        .single();

    if (profileError || !profile || profile.is_admin !== true) {
      return res.status(403).json({
        error: "Huna ruhusa ya admin"
      });
    }

    const { match_id } = req.body;

    if (!match_id) {
      return res.status(400).json({
        error: "Match ID inahitajika"
      });
    }

    const { data: match, error: matchError } =
      await supabase
        .from("matches")
        .select("id, competition, home_team, away_team, kickoff_at")
        .eq("id", match_id)
        .single();

    if (matchError || !match) {
      return res.status(404).json({
        error: "Mechi haijapatikana"
      });
    }

    const prompt = `
Wewe ni mchambuzi wa soka wa BAZASCORE.

Chambua mechi hii kwa Kiswahili:

Mashindano: ${match.competition}
Timu ya nyumbani: ${match.home_team}
Timu ya ugenini: ${match.away_team}
Tarehe: ${match.kickoff_at}

Toa mapendekezo manne:
1. 1X2: Home, Draw au Away.
2. Over/Under Goals: Over 2.5 au Under 2.5.
3. BTTS: Yes au No.
4. Correct Score: mfano 1-0.

Rudisha JSON pekee kwa muundo huu:

{
  "summary": "Muhtasari wa uchambuzi",
  "tips": [
    {
      "market": "1X2",
      "selection": "Home, Draw au Away",
      "odds": 1.80,
      "analysis": "Sababu za pendekezo"
    },
    {
      "market": "Over/Under Goals",
      "selection": "Over 2.5 au Under 2.5",
      "odds": 1.80,
      "analysis": "Sababu za pendekezo"
    },
    {
      "market": "BTTS",
      "selection": "Yes au No",
      "odds": 1.80,
      "analysis": "Sababu za pendekezo"
    },
    {
      "market": "Correct Score",
      "selection": "1-0",
      "odds": 5.00,
      "analysis": "Sababu za pendekezo"
    }
  ]
}

Muhimu:
- Odds ni makadirio tu, si odds halisi za kampuni za betting.
- Usibuni takwimu, majeruhi au taarifa za sasa ambazo hujapewa.
- Kama huna takwimu za kutosha, sema wazi kuwa uchambuzi ni wa awali.
- Hakuna utabiri uliohakikishwa.
- Toa tips nne tu.
`;

    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-6.3-astra",
      reasoning: { effort: "low" },
      store: false,
      input: prompt
    });

    let output = response.output_text;

    if (!output) {
      throw new Error("AI haikurudisha majibu");
    }

    output = output
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const result = JSON.parse(output);

    if (!Array.isArray(result.tips) || result.tips.length !== 4) {
      throw new Error("AI haijatoa mapendekezo manne");
    }

    const allowedMarkets = [
      "1X2",
      "Over/Under Goals",
      "BTTS",
      "Correct Score"
    ];

    const tipsToSave = result.tips.map((tip) => {
      if (!allowedMarkets.includes(tip.market)) {
        throw new Error("Market si sahihi");
      }

      const odds = Number(tip.odds);

      if (!Number.isFinite(odds) || odds < 1.01 || odds > 100) {
        throw new Error("Odds si sahihi");
      }

      if (!tip.selection || !tip.analysis) {
        throw new Error("Uchambuzi haujakamilika");
      }

      return {
        match_id: match.id,
        market: tip.market,
        selection: String(tip.selection),
        odds: odds,
        analysis:
          String(result.summary || "") +
          "\n\n" +
          String(tip.analysis),
        is_published: false
      };
    });

    const { data: savedTips, error: saveError } =
      await supabase
        .from("tips")
        .insert(tipsToSave)
        .select();

    if (saveError) {
      console.error("Supabase error:", saveError);
      throw new Error("Imeshindwa kuhifadhi uchambuzi kwenye database");
    }

    res.json({
      success: true,
      message: "Uchambuzi umefanyika na kuhifadhiwa",
      match: match,
      analysis: result,
      saved_tips: savedTips
    });

  } catch (error) {
    console.error("BAZASCORE error:", error);

    res.status(500).json({
      error: error.message || "Uchambuzi umeshindwa"
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("BAZASCORE AI Backend imeanza kwenye port " + PORT);
});
