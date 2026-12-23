
const express = require("express");
const cors = require("cors");
const path = require("path");
const OpenAI = require("openai");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// ENVIRONMENT VARIABLES
const requiredEnv = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OPENAI_API_KEY"
];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error("Variable haipo:", key);
    process.exit(1);
  }
}

// SUPABASE
const db = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

// OPENAI
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

// HOME
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "admin.html"));
});

// HEALTH CHECK
app.get("/health", (req, res) => {
  res.json({
    success: true,
    status: "BAZASCORE AI Backend is running"
  });
});

// ADMIN AUTHENTICATION
async function requireAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return res.status(401).json({
        error: "Login inahitajika. Ingia tena."
      });
    }

    const { data, error } = await db.auth.getUser(token);

    if (error || !data.user) {
      console.error("AUTH ERROR:", error);
      return res.status(401).json({
        error: "Akaunti haijathibitishwa. Ingia tena."
      });
    }

    const user = data.user;

    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("id, role, is_admin")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("PROFILE ERROR:", profileError);
      return res.status(500).json({
        error: "Tatizo la kusoma profile: " + profileError.message
      });
    }

    if (!profile) {
      console.log("PROFILE NOT FOUND:", user.id);
      return res.status(403).json({
        error: "Profile ya akaunti hii haijapatikana."
      });
    }

    console.log("ADMIN CHECK:", {
      user_id: user.id,
      role: profile.role,
      is_admin: profile.is_admin
    });

    if (
      String(profile.role || "").trim().toLowerCase() !== "admin" ||
      profile.is_admin !== true
    ) {
      return res.status(403).json({
        error: "Huna ruhusa ya Admin. Hakiki role na is_admin."
      });
    }

    req.user = user;
    req.profile = profile;
    next();

  } catch (error) {
    console.error("ADMIN AUTH ERROR:", error);
    return res.status(500).json({
      error: "Imeshindwa kuthibitisha Admin."
    });
  }
}

// KUONA MECHI
app.get("/admin/matches", requireAdmin, async (req, res) => {
  try {
    const { data, error } = await db
      .from("matches")
      .select("*")
      .order("kickoff_at", { ascending: true });

    if (error) throw error;

    res.json({
      success: true,
      matches: data || []
    });

  } catch (error) {
    console.error("MATCHES ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

// KUONGEZA MECHI
app.post("/admin/matches", requireAdmin, async (req, res) => {
  try {
    const {
      competition,
      home_team,
      away_team,
      kickoff_at
    } = req.body;

    if (!competition || !home_team || !away_team || !kickoff_at) {
      return res.status(400).json({
        error: "Jaza taarifa zote za mechi."
      });
    }

    const date = new Date(kickoff_at);

    if (isNaN(date.getTime())) {
      return res.status(400).json({
        error: "Tarehe ya mechi si sahihi."
      });
    }

    const { data, error } = await db
      .from("matches")
      .insert([{
        competition,
        home_team,
        away_team,
        kickoff_at: date.toISOString()
      }])
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      message: "Mechi imehifadhiwa.",
      match: data
    });

  } catch (error) {
    console.error("ADD MATCH ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

// KUFUTA MECHI
app.delete("/admin/matches/:id", requireAdmin, async (req, res) => {
  try {
    const { error } = await db
      .from("matches")
      .delete()
      .eq("id", req.params.id);

    if (error) throw error;

    res.json({
      success: true,
      message: "Mechi imefutwa."
    });

  } catch (error) {
    console.error("DELETE MATCH ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

// KUONA TIPS
app.get("/admin/tips", requireAdmin, async (req, res) => {
  try {
    const { data, error } = await db
      .from("tips")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    res.json({
      success: true,
      tips: data || []
    });

  } catch (error) {
    console.error("TIPS ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

// KUCHAPISHA AU KUFICHA TIP
app.patch("/admin/tips/:id/publish", requireAdmin, async (req, res) => {
  try {
    const { is_published } = req.body;

    if (typeof is_published !== "boolean") {
      return res.status(400).json({
        error: "Hali ya uchapishaji si sahihi."
      });
    }

    const { data, error } = await db
      .from("tips")
      .update({ is_published })
      .eq("id", req.params.id)
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      tip: data
    });

  } catch (error) {
    console.error("PUBLISH TIP ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

// KUFUTA TIP
app.delete("/admin/tips/:id", requireAdmin, async (req, res) => {
  try {
    const { error } = await db
      .from("tips")
      .delete()
      .eq("id", req.params.id);

    if (error) throw error;

    res.json({
      success: true,
      message: "Tip imefutwa."
    });

  } catch (error) {
    console.error("DELETE TIP ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

// AI MATCH ANALYSIS
app.post("/analyze-match", requireAdmin, async (req, res) => {
  try {
    const { match_id } = req.body;

    if (!match_id) {
      return res.status(400).json({
        error: "Match ID inahitajika."
      });
    }

    const { data: match, error: matchError } = await db
      .from("matches")
      .select("id, competition, home_team, away_team, kickoff_at")
      .eq("id", match_id)
      .single();

    if (matchError || !match) {
      return res.status(404).json({
        error: "Mechi haijapatikana."
      });
    }

    const prompt = `
Wewe ni mchambuzi wa soka wa BAZASCORE.

Chambua mechi hii kwa Kiswahili:

Mashindano: ${match.competition}
Nyumbani: ${match.home_team}
Ugenini: ${match.away_team}
Tarehe: ${match.kickoff_at}

Toa masoko manne:

1. 1X2: Home, Draw au Away.
2. Over/Under Goals: Over 2.5 au Under 2.5.
3. BTTS: Yes au No.
4. Correct Score: mfano 1-0.

Rudisha JSON pekee:
{
  "summary": "Muhtasari",
  "tips": [
    {
      "market": "1X2",
      "selection": "Home",
      "odds": 1.80,
      "analysis": "Sababu"
    },
    {
      "market": "Over/Under Goals",
      "selection": "Over 2.5",
      "odds": 1.80,
      "analysis": "Sababu"
    },
    {
      "market": "BTTS",
      "selection": "Yes",
      "odds": 1.80,
      "analysis": "Sababu"
    },
    {
      "market": "Correct Score",
      "selection": "1-0",
      "odds": 5.00,
      "analysis": "Sababu"
    }
  ]
}

Sheria:
- Odds ni makadirio, si odds halisi.
- Usibuni takwimu za sasa.
- Kama huna data za kutosha, sema uchambuzi ni wa awali.
- Hakuna utabiri uliohakikishwa.
- Rudisha tips nne tu.
`;

    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      store: false,
      input: prompt
    });

    let output = response.output_text;

    if (!output) {
      throw new Error("AI haikurudisha majibu.");
    }

    output = output
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const result = JSON.parse(output);

    const markets = [
      "1X2",
      "Over/Under Goals",
      "BTTS",
      "Correct Score"
    ];

    if (!Array.isArray(result.tips) || result.tips.length !== 4) {
      throw new Error("AI haijatoa tips nne.");
    }

    for (const market of markets) {
      if (result.tips.filter(t => t.market === market).length !== 1) {
        throw new Error("Masoko ya uchambuzi si sahihi.");
      }
    }

    const tips = result.tips.map(tip => {
      const odds = Number(tip.odds);

      if (
        !tip.selection ||
        !tip.analysis ||
        !Number.isFinite(odds) ||
        odds < 1.01 ||
        odds > 100
      ) {
        throw new Error("Taarifa za tip si sahihi.");
      }

      return {
        match_id: match.id,
        market: tip.market,
        selection: String(tip.selection),
        odds,
        analysis:
          String(result.summary || "") +
          "\n\n" +
          String(tip.analysis),
        is_published: false
      };
    });

    const { data: savedTips, error: saveError } = await db
      .from("tips")
      .insert(tips)
      .select();

    if (saveError) throw saveError;

    res.json({
      success: true,
      message: "Uchambuzi umefanyika.",
      match,
      analysis: result,
      saved_tips: savedTips
    });

  } catch (error) {
    console.error("BAZASCORE AI ERROR:", error);

    res.status(500).json({
      error: error.message || "Uchambuzi umeshindwa."
    });
  }
});

// SERVER
app.listen(PORT, "0.0.0.0", () => {
  console.log("BAZASCORE AI Backend imeanza kwenye port " + PORT);
});
