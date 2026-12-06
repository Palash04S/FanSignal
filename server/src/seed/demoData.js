// A deliberately fictional matchday. All match and player metrics are demo fixtures.
// This module is the source for the seed script: the API always reads from MongoDB.

export const SPORTS = ["Football", "Cricket", "Formula 1"];

const team = (name, short, image = "", colour = "#52606e") => ({ name, short, image, colour });

const ARS = team("Arsenal", "ARS", "arsenal");
const CHE = team("Chelsea", "CHE", "chelsea");
const MCI = team("Manchester City", "MCI", "city");
const LIV = team("Liverpool", "LIV", "liverpool");
const TOT = team("Tottenham Hotspur", "TOT", "spurs");
const AVL = team("Aston Villa", "AVL", "villa");
const NEW = team("Newcastle United", "NEW", "newcastle");
const BHA = team("Brighton & Hove Albion", "BHA", "brighton");
const MI = team("Mumbai Indians", "MI", "mi", "#1663bf");
const CSK = team("Chennai Super Kings", "CSK", "csk", "#a37c10");
const RB = team("Max Verstappen", "VER", "", "#4146a1");
const MCL = team("Lando Norris", "NOR", "", "#ce6715");
const BAR = team("Barcelona", "BAR", "barca");
const RMA = team("Real Madrid", "RMA", "madrid");
const MUN = team("Manchester United", "MUN", "united");
const EVE = team("Everton", "EVE", "everton");
const MIL = team("AC Milan", "MIL", "milan");
const INT = team("Inter Milan", "INT", "inter");
const JUV = team("Juventus", "JUV", "juventus");
const NAP = team("Napoli", "NAP", "napoli");
const PSG = team("Paris Saint-Germain", "PSG", "psg");
const OM = team("Olympique de Marseille", "OM", "marseille");
const RCB = team("Royal Challengers Bengaluru", "RCB", "rcb");
const KKR = team("Kolkata Knight Riders", "KKR", "kkr");
const GT = team("Gujarat Titans", "GT", "gt");
const DC = team("Delhi Capitals", "DC", "dc");
const LSG = team("Lucknow Super Giants", "LSG", "lsg");
const PBKS = team("Punjab Kings", "PBKS", "pbks");
const SRH = team("Sunrisers Hyderabad", "SRH", "srh");
const RR = team("Rajasthan Royals", "RR", "rr");
const RED_BULL = team("Red Bull Racing", "RBR", "", "#303b80");
const MCLAREN = team("McLaren", "MCL", "", "#a74800");
const CONSTRUCTORS = [
  MCLAREN,
  RED_BULL,
  team("Ferrari", "FER", "", "#b41d2d"),
  team("Mercedes", "MER", "", "#00746d"),
  team("Williams", "WIL", "", "#1755a8"),
  team("Aston Martin", "AMR", "", "#006653"),
];

const match = (id, [sport, league, region], teams, scores, status, clock, venue, day = 0) => ({
  id, sport, league, region, teams, scores, status, clock, venue, day,
});
const PL = ["Football", "Premier League", "England"];
const IPL = ["Cricket", "Indian Premier League", "India"];
const GP = ["Formula 1", "Abu Dhabi Grand Prix", "United Arab Emirates"];

const MATCH_LIST = [
  match("ars-che", PL, [ARS, CHE], ["2", "1"], "Live", "74′", "Emirates Stadium"),
  match("mci-liv", PL, [MCI, LIV], ["1", "1"], "Live", "58′", "Etihad Stadium"),
  match("tot-avl", PL, [TOT, AVL], ["–", "–"], "Upcoming", "20:00", "Tottenham Hotspur Stadium"),
  match("mi-csk", IPL, [MI, CSK], ["148/4", "172/6"], "Live", "16.2 ov", "Wankhede Stadium"),
  match("abu-gp", GP, [RB, MCL], ["P1", "P2"], "Live", "Lap 42/58", "Yas Marina Circuit"),
  match("new-bha", PL, [NEW, BHA], ["2", "0"], "Finished", "FT", "St James’ Park", -1),
  match("bar-rma", ["Football", "La Liga", "Spain"], [BAR, RMA], ["–", "–"], "Upcoming", "21:00", "Camp Nou", 1),
  match(
    "bvb-fcb",
    ["Football", "Bundesliga", "Germany"],
    [team("Borussia Dortmund", "BVB", "dortmund"), team("Bayern Munich", "FCB", "bayern")],
    ["1", "0"], "Finished", "FT", "Signal Iduna Park",
  ),
  match("mun-eve", PL, [MUN, EVE], ["1", "1"], "Finished", "FT", "Old Trafford"),
  match("mil-int", ["Football", "Serie A", "Italy"], [MIL, INT], ["1", "1"], "Live", "63′", "San Siro"),
  match("juv-nap", ["Football", "Serie A", "Italy"], [JUV, NAP], ["1", "1"], "Finished", "FT", "Allianz Stadium", -1),
  match("psg-om", ["Football", "Ligue 1", "France"], [PSG, OM], ["–", "–"], "Upcoming", "20:45", "Parc des Princes", 1),
  match("rcb-kkr", IPL, [RCB, KKR], ["176/5", "174/7"], "Finished", "19.4 ov", "M. Chinnaswamy Stadium"),
  match("dc-gt", IPL, [DC, GT], ["–", "–"], "Upcoming", "19:30", "Arun Jaitley Stadium"),
  match("pbks-lsg", IPL, [PBKS, LSG], ["183/5", "178/8"], "Finished", "20 ov", "Mullanpur Cricket Stadium", -1),
  match("rr-srh", IPL, [RR, SRH], ["–", "–"], "Upcoming", "15:30", "Sawai Mansingh Stadium", 1),
];

// A race scorecard highlights the leaders while its entry list includes their rivals.
const TEAM_DIRECTORY = new Map();
for (const fixture of MATCH_LIST) {
  const racing = fixture.sport === "Formula 1";
  const entrants = racing ? CONSTRUCTORS : fixture.teams;
  fixture.teamCodes = entrants.map((t) => t.short);
  for (const entrant of entrants) {
    TEAM_DIRECTORY.set(entrant.short, {
      ...entrant,
      sport: fixture.sport,
      competition: racing ? "Formula 1" : fixture.league,
    });
  }
}

const ev = (id, match, clock, offset, title, body, why, kind, player, severity, impact, extra = {}) => ({
  id, match, clock, offset, title, body, why, kind, player, severity, impact, ...extra,
});

const BASE_EVENTS = [
  ev("saka-goal", "ars-che", "72′", 2, "Saka puts Arsenal ahead",
    "Bukayo Saka finds the far corner to give Arsenal a 2–1 lead.",
    "The teams were level before this finish. Chelsea now need a goal to draw level, while Arsenal can defend their lead.",
    "Goal", "saka", 96, 96),
  ev("jadeja-wicket", "mi-csk", "16.2 ov", 4, "A breakthrough for Chennai",
    "Jadeja breaks Mumbai’s partnership with a wicket in the chase.",
    "Mumbai still need 25 from 22 balls. A new batter has to settle in with six wickets in hand.",
    "Wicket", "jadeja", 89, 90),
  ev("norris-pit", "abu-gp", "Lap 40", 7, "Norris switches to hard tyres",
    "McLaren bring Norris in for fresh hard tyres on lap 40.",
    "Norris has 18 laps to run after the stop. His tyre life and the time spent in traffic now shape his chase of Verstappen.",
    "Pit stop", "norris", 60, 68),
  ev("salah-goal", "mci-liv", "49′", 9, "Salah levels the score",
    "Salah brings Liverpool level at the Etihad.",
    "The equaliser removes City’s one-goal advantage and leaves either team a goal from taking the lead.",
    "Goal", "salah", 83, 80),
  ev("csk-six", "mi-csk", "14.4 ov", 12, "Mumbai clear the boundary",
    "A six moves the chase forward.",
    "Six runs from a single ball ease the pressure on Mumbai’s remaining batters.",
    "Six", "rohit", 53, 58),
  ev("verstappen-lead", "abu-gp", "Lap 34", 15, "Verstappen leads the field",
    "Verstappen heads the timing sheet on lap 34.",
    "Leading gives him clear air while the cars behind respond to the next pit window.",
    "Position", "max", 55, 52),
  ev("palmer-goal", "ars-che", "51′", 23, "Chelsea draw level",
    "Palmer makes it 1–1 after the interval.",
    "Chelsea have erased Arsenal’s first-half lead and brought the score back level.",
    "Goal", "palmer", 82, 83),
  ev("saka-opening", "ars-che", "28′", 46, "Arsenal open the scoring",
    "Saka opens the scoring for the hosts.",
    "The opening goal gives Arsenal a lead to protect.",
    "Goal", "saka", 74, 75),
  ev("kickoff", "ars-che", "1′", 73, "Kick-off at the Emirates",
    "The match gets under way.",
    "Both sides begin level on goals.",
    "Kick-off", null, 10, 9),
  ev("pulisic-derby", "mil-int", "45′", 18, "Pulisic brings Milan level",
    "Christian Pulisic finishes a cut-back just before half-time.",
    "The equaliser cancels out Lautaro’s opener and takes the derby into the interval at 1–1.",
    "Goal", "pulisic", 81, 85),
  ev("lautaro-derby", "mil-int", "24′", 39, "Lautaro opens the derby scoring",
    "Lautaro Martínez gets across his marker to put Inter ahead.",
    "Inter have the first goal and can look for space behind Milan as the hosts push forward.",
    "Goal", "lautaro", 74, 76),
  ev("kohli-chase", "rcb-kkr", "19.4 ov", 58, "Kohli finishes the chase",
    "Virat Kohli hits the winning boundary to finish on 67 in Bengaluru.",
    "The boundary takes Bengaluru past Kolkata’s 174 with five wickets in hand.",
    "Boundary", "kohli", 93, 95),
  ev("fernandes-level", "mun-eve", "82′", 95, "Fernandes earns United a point",
    "Bruno Fernandes makes it 1–1 in the closing stages at Old Trafford.",
    "The late equaliser erases Everton’s lead and proves enough to share the points.",
    "Goal", "fernandes", 85, 86),
  ev("arshdeep-finish", "pbks-lsg", "19.5 ov", 1440, "Arshdeep closes the door",
    "Arshdeep Singh takes his third wicket with one delivery remaining.",
    "Lucknow’s lower order needs a boundary from the final ball. Punjab go on to defend 183.",
    "Wicket", "arshdeep", 82, 83),
  ev("piastri-podium", "abu-gp", "Lap 27", 32, "Piastri takes third",
    "Oscar Piastri moves into the final podium position.",
    "With Norris running second, McLaren now have two cars in the leading three.",
    "Position", "piastri", 62, 68),
].sort((a, b) => a.offset - b.offset);

// Scripted events released one at a time by the matchday replay.
// `matchPatch` is applied to the match scorecard when the event is played.
const REPLAY_EVENTS = [
  ev("saka-cross", "ars-che", "76′", 0, "Arsenal win a corner",
    "Saka’s cross is blocked behind.",
    "Arsenal get a set-piece opportunity while protecting their one-goal lead.",
    "Corner", "saka", 41, 36, { replayStep: 1, matchPatch: { clock: "76′" } }),
  ev("chase-four", "mi-csk", "16.3 ov", 0, "Mumbai find the rope",
    "Mumbai hit four off the next delivery.",
    "The chase moves to 152/4. Mumbai need 21 from 21 balls.",
    "Boundary", null, 68, 65, { replayStep: 2, matchPatch: { clock: "16.3 ov", scores: ["152/4", "172/6"] } }),
  ev("nor-lap", "abu-gp", "Lap 43", 0, "Norris holds second",
    "Norris completes another lap in second place.",
    "With 15 laps remaining, Norris stays in touch with the race leader.",
    "Position", "norris", 36, 29, { replayStep: 3, matchPatch: { clock: "Lap 43/58" } }),
];

const METRICS = {
  Football: ["Goals", "Shots", "Chances created"],
  Cricket: ["Runs", "Wickets", "Catches"],
  "Formula 1": ["Position", "Pit stops", "Laps led"],
};

// Each row: stable profile ID, name, role, demo statistics and five form ratings.
const ROSTERS = {
  ARS: [["odegaard", "Martin Ødegaard", "Midfielder", [0, 2, 4], [7.7, 7.1, 8.3, 7.6, 8.2]]],
  CHE: [["enzo", "Enzo Fernández", "Midfielder", [0, 1, 2], [6.9, 7.7, 7.2, 7.5, 7.4]]],
  MCI: [
    ["haaland", "Erling Haaland", "Striker", [1, 4, 1], [8.1, 7.3, 8.7, 7.6, 8.3]],
    ["foden", "Phil Foden", "Attacking midfielder", [0, 2, 3], [7.3, 7.6, 6.9, 7.8, 7.7]],
  ],
  LIV: [["mac-allister", "Alexis Mac Allister", "Midfielder", [0, 1, 3], [7.3, 7.1, 7.7, 7.2, 7.6]]],
  TOT: [
    ["solanke", "Dominic Solanke", "Striker", [1, 3, 1], [7.2, 7.9, 6.8, 7.1, 7.8]],
    ["kulusevski", "Dejan Kulusevski", "Attacking midfielder", [0, 2, 2], [7.6, 7.1, 7.4, 7.6, 7.2]],
  ],
  AVL: [
    ["watkins", "Ollie Watkins", "Striker", [2, 4, 1], [7.2, 6.8, 7.8, 7.3, 8.5]],
    ["rogers", "Morgan Rogers", "Attacking midfielder", [0, 2, 3], [6.8, 7.2, 7.5, 7.1, 7.8]],
  ],
  NEW: [
    ["gordon", "Anthony Gordon", "Winger", [1, 3, 2], [7.2, 7.5, 7.1, 7.9, 8.1]],
    ["guimaraes", "Bruno Guimarães", "Midfielder", [0, 1, 3], [7.5, 7.3, 7.6, 7.4, 7.8]],
  ],
  BHA: [
    ["mitoma", "Kaoru Mitoma", "Winger", [0, 2, 2], [7.1, 7.7, 7.2, 7.4, 6.9]],
    ["welbeck", "Danny Welbeck", "Striker", [0, 3, 1], [7.3, 7.1, 7.5, 7.8, 6.8]],
  ],
  BAR: [
    ["yamal", "Lamine Yamal", "Winger", [1, 4, 3], [7.9, 8.2, 7.6, 8.4, 8.5]],
    ["pedri", "Pedri", "Midfielder", [0, 1, 4], [7.8, 8.2, 7.5, 8.0, 8.1]],
  ],
  RMA: [
    ["mbappe", "Kylian Mbappé", "Forward", [2, 5, 1], [8.4, 7.4, 8.6, 8.1, 8.8]],
    ["bellingham", "Jude Bellingham", "Midfielder", [1, 2, 2], [7.6, 8.2, 7.4, 7.8, 8.1]],
  ],
  BVB: [
    ["guirassy", "Serhou Guirassy", "Striker", [1, 4, 1], [7.1, 7.8, 8.1, 7.3, 8.0]],
    ["brandt", "Julian Brandt", "Attacking midfielder", [0, 1, 3], [7.0, 7.2, 7.7, 7.4, 7.6]],
  ],
  FCB: [
    ["kane", "Harry Kane", "Striker", [0, 4, 2], [8.7, 8.1, 7.9, 8.4, 7.0]],
    ["musiala", "Jamal Musiala", "Attacking midfielder", [0, 2, 2], [7.7, 8.4, 7.9, 8.2, 7.1]],
  ],
  MUN: [
    ["fernandes", "Bruno Fernandes", "Attacking midfielder", [1, 3, 4], [7.8, 7.2, 8.0, 7.4, 8.3]],
    ["amad", "Amad Diallo", "Winger", [0, 2, 2], [6.9, 7.1, 7.6, 7.4, 7.5]],
  ],
  EVE: [
    ["ndiaye", "Iliman Ndiaye", "Forward", [1, 2, 2], [7.1, 7.2, 7.7, 6.9, 7.9]],
    ["garner", "James Garner", "Midfielder", [0, 1, 2], [6.7, 7.0, 7.3, 7.1, 7.2]],
  ],
  MIL: [
    ["leao", "Rafael Leão", "Winger", [0, 3, 2], [7.8, 8.2, 7.2, 7.6, 7.3]],
    ["pulisic", "Christian Pulisic", "Winger", [1, 3, 2], [7.4, 7.8, 8.1, 7.5, 8.2]],
  ],
  INT: [
    ["lautaro", "Lautaro Martínez", "Striker", [1, 4, 1], [8.1, 7.7, 7.2, 8.3, 8.0]],
    ["barella", "Nicolò Barella", "Midfielder", [0, 2, 3], [7.6, 7.3, 7.8, 7.1, 7.9]],
  ],
  JUV: [
    ["yildiz", "Kenan Yıldız", "Forward", [1, 3, 1], [7.4, 7.7, 7.1, 7.8, 8.0]],
    ["locatelli", "Manuel Locatelli", "Midfielder", [0, 1, 2], [7.1, 7.3, 7.0, 7.6, 7.4]],
  ],
  NAP: [
    ["lukaku", "Romelu Lukaku", "Striker", [1, 3, 1], [7.0, 7.8, 8.1, 7.2, 7.9]],
    ["mctominay", "Scott McTominay", "Midfielder", [0, 2, 2], [7.4, 7.7, 7.1, 8.1, 7.5]],
  ],
  PSG: [
    ["dembele", "Ousmane Dembélé", "Forward", [1, 4, 2], [7.9, 8.6, 8.1, 7.8, 8.4]],
    ["vitinha", "Vitinha", "Midfielder", [0, 1, 4], [7.8, 8.2, 7.6, 8.3, 8.1]],
  ],
  OM: [
    ["gouiri", "Amine Gouiri", "Forward", [1, 3, 1], [7.0, 7.4, 7.1, 7.8, 7.9]],
    ["hojbjerg", "Pierre-Emile Højbjerg", "Midfielder", [0, 1, 2], [7.2, 7.5, 7.0, 7.4, 7.3]],
  ],
  MI: [
    ["bumrah", "Jasprit Bumrah", "Fast bowler", [0, 2, 0], [8.3, 8.6, 7.5, 8.1, 8.4]],
    ["suryakumar", "Suryakumar Yadav", "Batter", [42, 0, 1], [7.5, 8.1, 7.2, 8.3, 7.8]],
  ],
  CSK: [
    ["dhoni", "MS Dhoni", "Wicketkeeper-batter", [24, 0, 2], [7.2, 6.9, 7.7, 7.1, 7.8]],
    ["gaikwad", "Ruturaj Gaikwad", "Batter", [56, 0, 1], [7.7, 7.1, 8.2, 7.4, 8.3]],
  ],
  RCB: [
    ["kohli", "Virat Kohli", "Batter", [67, 0, 1], [8.1, 7.4, 8.7, 7.9, 8.6]],
    ["patidar", "Rajat Patidar", "Batter", [38, 0, 1], [7.2, 7.6, 7.0, 7.8, 7.7]],
    ["hazlewood", "Josh Hazlewood", "Fast bowler", [0, 2, 0], [7.6, 8.1, 7.2, 7.8, 8.0]],
  ],
  KKR: [
    ["narine", "Sunil Narine", "All-rounder", [35, 1, 0], [8.1, 7.3, 7.7, 8.4, 7.9]],
    ["russell", "Andre Russell", "All-rounder", [27, 1, 1], [7.1, 8.3, 6.9, 7.8, 7.6]],
    ["varun", "Varun Chakaravarthy", "Spin bowler", [0, 2, 0], [7.8, 7.6, 8.4, 7.2, 8.0]],
  ],
  GT: [
    ["gill", "Shubman Gill", "Batter", [62, 0, 1], [7.7, 8.2, 7.1, 8.0, 8.5]],
    ["rashid", "Rashid Khan", "Spin bowler", [12, 2, 0], [7.8, 8.4, 7.2, 7.7, 8.2]],
    ["sudarshan", "Sai Sudharsan", "Batter", [45, 0, 0], [7.4, 7.8, 8.1, 7.2, 7.9]],
  ],
  DC: [
    ["rahul", "KL Rahul", "Wicketkeeper-batter", [54, 0, 2], [7.3, 7.9, 7.6, 8.1, 8.2]],
    ["axar", "Axar Patel", "All-rounder", [21, 1, 1], [7.6, 7.4, 7.8, 7.1, 7.7]],
    ["starc", "Mitchell Starc", "Fast bowler", [4, 2, 0], [7.1, 8.0, 7.6, 7.2, 8.1]],
  ],
  LSG: [
    ["pant", "Rishabh Pant", "Wicketkeeper-batter", [44, 0, 1], [7.6, 7.0, 8.1, 7.4, 7.9]],
    ["pooran", "Nicholas Pooran", "Wicketkeeper-batter", [58, 0, 0], [7.8, 8.4, 7.2, 8.0, 8.3]],
    ["bishnoi", "Ravi Bishnoi", "Spin bowler", [2, 2, 1], [7.2, 7.7, 7.1, 7.5, 8.0]],
  ],
  PBKS: [
    ["shreyas", "Shreyas Iyer", "Batter", [59, 0, 1], [7.7, 7.4, 8.1, 7.2, 8.3]],
    ["arshdeep", "Arshdeep Singh", "Fast bowler", [1, 3, 0], [7.6, 8.0, 7.2, 7.9, 8.5]],
    ["prabhsimran", "Prabhsimran Singh", "Wicketkeeper-batter", [32, 0, 1], [7.0, 7.4, 7.1, 7.8, 7.5]],
  ],
  SRH: [
    ["cummins", "Pat Cummins", "Fast bowler", [14, 2, 1], [7.7, 8.1, 7.3, 7.8, 8.2]],
    ["head", "Travis Head", "Batter", [63, 0, 1], [8.2, 7.1, 8.5, 7.8, 8.6]],
    ["abhishek", "Abhishek Sharma", "Batting all-rounder", [41, 0, 0], [7.3, 8.2, 7.0, 7.7, 7.9]],
  ],
  RR: [
    ["samson", "Sanju Samson", "Wicketkeeper-batter", [51, 0, 2], [7.6, 7.1, 8.0, 7.8, 8.2]],
    ["jaiswal", "Yashasvi Jaiswal", "Batter", [46, 0, 1], [7.4, 8.1, 7.2, 7.8, 8.0]],
    ["parag", "Riyan Parag", "Batting all-rounder", [29, 1, 0], [7.1, 7.5, 7.8, 7.2, 7.6]],
  ],
  RBR: [["tsunoda", "Yuki Tsunoda", "Driver", [10, 1, 0], [7.0, 7.4, 7.2, 7.6, 7.1]]],
  MCL: [["piastri", "Oscar Piastri", "Driver", [3, 1, 4], [8.3, 8.6, 7.9, 8.2, 8.4]]],
  FER: [
    ["leclerc", "Charles Leclerc", "Driver", [4, 1, 0], [8.2, 7.9, 8.4, 8.1, 8.3]],
    ["hamilton", "Lewis Hamilton", "Driver", [5, 2, 0], [7.8, 8.1, 7.7, 8.4, 8.0]],
  ],
  MER: [
    ["russell-f1", "George Russell", "Driver", [6, 1, 0], [8.1, 7.9, 8.3, 8.2, 7.9]],
    ["antonelli", "Kimi Antonelli", "Driver", [7, 1, 0], [7.1, 7.8, 7.4, 7.9, 7.7]],
  ],
  WIL: [
    ["albon", "Alex Albon", "Driver", [8, 1, 0], [7.5, 7.8, 7.2, 8.0, 7.6]],
    ["sainz", "Carlos Sainz", "Driver", [9, 2, 0], [7.7, 7.4, 8.1, 7.8, 7.5]],
  ],
  AMR: [
    ["alonso", "Fernando Alonso", "Driver", [11, 1, 0], [7.8, 7.4, 7.9, 7.5, 7.3]],
    ["stroll", "Lance Stroll", "Driver", [12, 2, 0], [6.9, 7.2, 7.0, 7.4, 7.1]],
  ],
};

const player = (id, name, sport, side, role, stats, form) => ({
  id, name, sport, teamCode: side.short, role, stats, form,
});

const PLAYER_LIST = [
  player("saka", "Bukayo Saka", "Football", ARS, "Winger", { Goals: 2, Shots: 4, "Chances created": 3 }, [7.2, 7.6, 8.1, 7.7, 8.8]),
  player("palmer", "Cole Palmer", "Football", CHE, "Attacking midfielder", { Goals: 1, Shots: 3, "Chances created": 2 }, [7.5, 7.1, 8, 7.3, 7.8]),
  player("salah", "Mohamed Salah", "Football", LIV, "Forward", { Goals: 1, Shots: 2, "Chances created": 1 }, [7.1, 7.8, 8.2, 7.6, 8]),
  player("jadeja", "Ravindra Jadeja", "Cricket", CSK, "All-rounder", { Runs: 22, Wickets: 2, Catches: 1 }, [7.6, 6.9, 7.7, 8.2, 8.3]),
  player("rohit", "Rohit Sharma", "Cricket", MI, "Batter", { Runs: 48, Wickets: 0, Catches: 1 }, [7.1, 7.7, 6.8, 8.1, 7.4]),
  player("norris", "Lando Norris", "Formula 1", MCLAREN, "Driver", { Position: 2, "Pit stops": 2, "Laps led": 7 }, [8.2, 8.5, 7.9, 8.3, 8.6]),
  player("max", "Max Verstappen", "Formula 1", RED_BULL, "Driver", { Position: 1, "Pit stops": 1, "Laps led": 31 }, [8.8, 8.2, 8.6, 9, 8.8]),
];
for (const [code, members] of Object.entries(ROSTERS)) {
  const side = TEAM_DIRECTORY.get(code);
  for (const [id, name, role, metrics, form] of members) {
    const keys = METRICS[side.sport];
    if (metrics.length !== keys.length) throw new Error("Metric mismatch for " + id);
    PLAYER_LIST.push(
      player(id, name, side.sport, side, role, Object.fromEntries(keys.map((k, i) => [k, metrics[i]])), form),
    );
  }
}

const SCENARIO_LIST = [
  {
    id: "goal", match: "ars-che", event: "saka-goal",
    question: "What if Saka’s shot went wide?", field: "Arsenal goals", before: 2, delta: -1, unit: "goals",
    analysis: "At the 72nd minute the score would stay level at 1–1. Chelsea could keep their shape instead of immediately chasing an equaliser.",
    limit: "Only the outcome of this shot changes. Later chances and the final result are unknown.",
  },
  {
    id: "wicket", match: "mi-csk", event: "jadeja-wicket",
    question: "What if the catch was dropped?", field: "Mumbai wickets lost", before: 4, delta: -1, unit: "wickets",
    analysis: "Mumbai would stay on 148/3 with the established batter still at the crease. They would still need 25 from 22 balls.",
    limit: "Assumes a dot ball and no run on the dropped chance. Future scoring is unknown.",
  },
  {
    id: "pit", match: "abu-gp", event: "norris-pit",
    question: "What if Norris pitted one lap earlier?", field: "Pit-stop lap", before: 40, delta: -1, unit: "lap",
    analysis: "Norris would begin his hard-tyre stint one lap earlier, giving him fresh rubber sooner and one more lap to manage before the finish.",
    limit: "The compound and pit-stop duration are held constant. Traffic and finishing position are unknown.",
  },
  {
    id: "equaliser", match: "ars-che", event: "palmer-goal",
    question: "What if Palmer missed the equaliser?", field: "Chelsea goals at 51′", before: 1, delta: -1, unit: "goals",
    analysis: "Arsenal would still lead 1–0 immediately after the shot. Chelsea would need another chance to draw level.",
    limit: "The comparison ends at the 51st minute. Later goals and the final score are unknown.",
  },
  {
    id: "boundary", match: "mi-csk", event: "csk-six",
    question: "What if the six bounced for four?", field: "Runs from this delivery", before: 6, delta: -2, unit: "runs",
    analysis: "Mumbai would score four from the ball. With the same number of deliveries remaining, the chase would require two additional runs.",
    limit: "The ball is legal in both scenarios. No extras or other runs are added.",
  },
  {
    id: "late-pit", match: "abu-gp", event: "norris-pit",
    question: "What if Norris pitted one lap later?", field: "Pit-stop lap", before: 40, delta: 1, unit: "lap",
    analysis: "Norris would spend one additional lap on the previous tyres. His final hard-tyre stint would be one lap shorter.",
    limit: "The tyres and stop duration are held constant. Available information cannot determine the effect on track position.",
  },
];

/** The complete demo catalogue, in the order the frontend expects. */
export function demoCatalog() {
  const clone = (x) => structuredClone(x);
  return {
    teams: clone([...TEAM_DIRECTORY.values()]),
    matches: clone(MATCH_LIST),
    events: clone([...BASE_EVENTS.map((e) => ({ ...e, replayStep: 0 })), ...REPLAY_EVENTS]),
    players: clone(PLAYER_LIST),
    scenarios: clone(SCENARIO_LIST),
  };
}
