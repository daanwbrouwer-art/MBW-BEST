// Warm-up decks: 4 categories × 2 genders, built head-to-toe (Raise → joint sweep → activate + rehearse).
// Source: complete set/MBW-warm-up-decks-2026-12-16.md (v2). Same warm-up for every difficulty, free for everyone.
import type { WorkoutGender } from "@/hooks/use-workout";
import type { DeckCategory } from "@/types/workout";

export interface WarmUpMove {
  name: string;
  dose: string;
  /** Planning time only (keeps each deck at 5–8 min); the app does not run a timer. */
  secs: number;
  /** How to do it, in order. The first step is the short version shown under the card. */
  steps: string[];
}

const M = (
  name: string,
  dose: string,
  secs: number,
  steps: string[],
): WarmUpMove => ({ name, dose, secs, steps });

// ---- Raise ----
const march = (secs: number, name = "High Knee March") =>
  M(name, "Easy pace, arms swinging", secs, [
    "March on the spot, lifting each knee towards hip height.",
    "Swing your arms in time with your legs.",
    "Start slow and build the pace over the first half.",
    "Easy effort: you should still be able to talk.",
  ]);

// ---- Joint sweep, head → toe ----
const neck = (secs: number, quick = false) => [
  M(
    "Neck Tilts & Turns",
    quick ? "One easy round" : "3 each way",
    secs - 15,
    [
      "Stand tall and slowly tilt your ear towards one shoulder, then the other.",
      "Turn your head to look over each shoulder.",
      "Nod gently: chin towards your chest, then back to level.",
      "Keep it slow. No fast full head circles, and don't drop your head far back.",
    ],
  ),
  M("Shoulder Rolls", "5 back + 5 forward", 15, [
    "Stand tall with your arms hanging loose and lift your shoulders towards your ears.",
    "Roll them back and down, squeezing your shoulder blades together behind you.",
    "Do 5 big, slow circles back, then 5 forward.",
    "Only the shoulders move; neck and arms stay relaxed.",
  ]),
];
const armCircles = (secs = 40) =>
  M("Arm Circles", "10 forward + 10 back", secs, [
    "Stand tall with your arms straight out to the sides.",
    "Draw small circles forward, then let them grow bigger and bigger.",
    "After 10, reverse: small to big circles backwards.",
    "Keep your ribs down and your shoulders away from your ears.",
  ]);
const elbows = (secs: number) =>
  M("Elbow Circles & Forearm Turns", "10 each way + 10 turns", secs, [
    "Lift your arms out to the sides at shoulder height.",
    "Keep your upper arms still and circle your forearms around the elbows.",
    "10 circles one way, then 10 the other way.",
    "Then turn your palms up and down 10 times, like turning a key.",
  ]);
const wrists = (secs: number, circlesOnly = false) =>
  M(
    "Wrist Prep",
    circlesOnly ? "Circles + 2 short stretches" : "Circles + 2 stretches",
    secs,
    circlesOnly
      ? [
          "Make loose fists and circle your wrists slowly, 10 times each way.",
          "Arm straight in front: with the other hand, gently pull the fingers back towards you. Hold 5 s.",
          "Bend the hand down and gently pull the back of the hand towards you. Hold 5 s.",
          "Switch arms. A gentle stretch, never painful.",
        ]
      : [
          "Circle your wrists slowly, 10 times each way.",
          "Arm straight in front: with the other hand, gently pull the fingers back towards you. Hold 10 s.",
          "Bend the hand down and gently pull the back of the hand towards you. Hold 10 s.",
          "Switch arms. A gentle stretch, never painful.",
        ],
  );
const hipCircles = (secs = 40, reps = 10) =>
  M("Hip Circles", `${reps} each way`, secs, [
    "Stand with your feet hip-width apart, hands on your hips.",
    "Draw big, slow circles with your hips, as if drawing inside a hula hoop.",
    `${reps} circles one way, then ${reps} the other way.`,
    "Keep your head and shoulders quiet; only the hips move.",
  ]);
const ankles = (secs = 45) => [
  M("Ankle Circles", "8 each way per foot", secs - 20, [
    "Stand on one leg and rest the toes of the other foot on the floor, heel up.",
    "Keep the toes on the floor and draw slow circles with the heel, 8 each way.",
    "Keep that foot relaxed, with almost no weight on it. Switch feet.",
    "A hand on a wall is fine.",
  ]),
  M("Calf Raise", "12 raises", 20, [
    "Stand on both feet, hip-width apart.",
    "Rise onto your toes as high as you can and pause for a moment.",
    "Lower slowly, all the way to the floor. 12 times.",
  ]),
];

// ---- Spine ----
const catCow = () =>
  M("Cat-Cow", "8 slow rounds", 40, [
    "Start on all fours: hands under shoulders, knees under hips.",
    "Breathe out and round your back up towards the ceiling, chin to chest.",
    "Breathe in and let your belly sink, chest forward, eyes up.",
    "Move slowly, one vertebra at a time.",
  ]);
const openBook = () =>
  M("Open Book", "5 per side", 60, [
    "Lie on your side, knees bent to 90°, arms straight out in front, palms together.",
    "Lift the top arm up and over, opening your chest towards the ceiling.",
    "Let your eyes follow your hand; keep your knees together on the floor.",
    "Pause, then close the book slowly. Switch sides after 5.",
  ]);

// ---- Hips & legs ----
const hipHinge = () =>
  M("Hip Hinge", "10 slow reps", 40, [
    "Stand tall, feet hip-width, hands on your hips, knees soft.",
    "Push your hips back as if closing a door with your bottom.",
    "Keep your back flat; your chest leans forward on its own.",
    "Stop when you feel the back of your legs stretch, then stand tall and squeeze your glutes.",
  ]);
const wgs = () =>
  M("World's Greatest Stretch", "3 per side", 60, [
    "Step into a long lunge, back knee off the floor.",
    "Put the hand on the same side as the front foot on the floor inside that foot.",
    "Rotate your other arm up to the ceiling and follow it with your eyes.",
    "Bring the hand back down, step up, and switch sides.",
  ]);
const latLunge = (dose = "5 per side", secs = 50) =>
  M("Lateral Lunge", dose, secs, [
    "Stand with your feet wide, toes forward.",
    "Sit back into one hip, bending that knee; keep the other leg straight.",
    "Go all the way down if you can, until you almost sit on your ankle. Only as deep as your heel stays on the floor.",
    "Knee follows your toes and your chest stays up.",
    "Push back to the middle and switch sides.",
  ]);
const legSwings = (frontBackOnly: boolean, secs: number) =>
  M(
    "Leg Swings",
    frontBackOnly
      ? "10 per leg, front-back"
      : "10 per leg, front-back + side-side",
    secs,
    [
      "Stand tall on one leg. Hold a wall or a chair if you need balance.",
      "Swing the free leg forward and back, starting small.",
      "Let the swing grow bigger as the leg loosens. Never force it.",
      frontBackOnly
        ? "Switch legs after 10."
        : "Then face the wall and swing the leg side to side across your body. Switch legs.",
    ],
  );
const squat = () =>
  M("Regular Squat", "8, last 3 faster", 40, [
    "Feet shoulder-width, toes slightly out.",
    "Sit back and down as if onto a chair; chest up, heels down.",
    "Knees follow your toes.",
    "Do the first 5 slowly, then the last 3 a bit faster.",
  ]);
const sumo = () =>
  M("Sumo Squat", "8 slow reps", 40, [
    "Stand with your feet wide, toes pointing out.",
    "Lower slowly, pushing your knees out over your toes.",
    "Keep your chest up and your weight in your heels.",
    "Stand up and squeeze your glutes at the top.",
  ]);
const glutes = (secs = 50, hold = true) =>
  M("Glute Bridge", hold ? "10, 2 s hold at the top" : "10 reps", secs, [
    "Lie on your back, knees bent, feet flat and hip-width apart.",
    "Push through your heels and lift your hips until knees, hips and shoulders line up.",
    hold
      ? "Squeeze your glutes and hold 2 seconds at the top."
      : "Squeeze your glutes at the top.",
    "Lower slowly. Don't arch your lower back.",
  ]);
const clamshell = () =>
  M("Clamshell", "10 per side", 60, [
    "Lie on your side, knees bent, feet together, head on your arm.",
    "Keep your feet touching and open the top knee like a clam.",
    "Don't let your hips roll back; only the knee moves.",
    "Lower slowly. Switch sides after 10.",
  ]);
const balance = (dose: string, secs: number) =>
  M("Single-Leg Balance Hold", dose, secs, [
    "Stand on one leg with a soft knee.",
    "Keep the knee right over your toes; don't let it fall inwards.",
    "Hips level, stand tall, eyes on a fixed point.",
    "Switch legs. Hold a wall lightly if you wobble.",
  ]);

// ---- Core & activation ----
const breathing = () =>
  M("Belly Breathing + Pelvic-Floor Lift", "3 slow breaths", 30, [
    "Lie on your back with your knees bent (or stand), one hand on your belly.",
    "Breathe in through your nose and let your belly rise.",
    "As you breathe out, gently lift your pelvic floor, as if stopping the flow of urine.",
    "Relax fully on the next breath in.",
  ]);
const deadBug = () =>
  M("Dead Bug", "6 per side", 50, [
    "Lie on your back, arms up to the ceiling, knees bent at 90° above your hips.",
    "Press your lower back gently into the floor.",
    "Slowly reach one arm back and the opposite leg out long.",
    "Return and switch sides. Your back stays on the floor the whole time.",
  ]);
const birdDog = () =>
  M("Bird Dog", "5 per side", 50, [
    "Start on all fours: hands under shoulders, knees under hips.",
    "Reach one arm forward and the opposite leg back until both are long.",
    "Keep your hips level, as if a glass of water sat on your back.",
    "Hold 2 seconds, return, switch sides.",
  ]);
const sidePlank = () =>
  M("Side Plank", "15 s per side", 40, [
    "Lie on your side, elbow right under your shoulder.",
    "Lift your hips so your body makes one straight line.",
    "Knees down is a fine easier version.",
    "Hold 15 seconds, then switch sides.",
  ]);
const hollow = () =>
  M("Hollow Body Hold", "15 s", 15, [
    "Lie on your back and press your lower back into the floor.",
    "Lift your shoulders and legs a little off the floor, arms reaching long.",
    "Ribs down. Bend your knees to make it easier.",
    "Hold 15 seconds, breathing calmly.",
  ]);

// ---- Shoulder blades & rehearsal ----
const scapPushUp = (knees: boolean) =>
  M("Scapular Push-up", knees ? "10 (knees down is fine)" : "10 reps", 40, [
    knees
      ? "Get into a plank on your hands; knees down is fine."
      : "Get into a plank on your hands, arms straight.",
    "Keep your arms straight and let your chest sink down; your shoulder blades squeeze together.",
    "Then push the floor away so your upper back lifts and rounds; the shoulder blades spread apart.",
    "Only the shoulder blades move; elbows stay locked.",
  ]);
const proneYTW = () =>
  M("Lying Shoulder Raise", "4 per letter", 60, [
    "Lie face down, forehead resting on a towel, thumbs up.",
    "Lift your arms into a Y above your head, hold 2 s, lower.",
    "Then a T out to the sides, then a W with elbows bent.",
    "Squeeze your shoulder blades back and down. Small lifts are enough.",
  ]);
const inchworm = (reps: string, secs: number) =>
  M("Inchworm", reps, secs, [
    "Stand tall, then fold forward and put your hands on the floor (bend your knees if needed).",
    "Walk your hands out until you are in a plank.",
    "Walk your hands back towards your feet.",
    "Roll up to standing and repeat.",
  ]);
const pikeHold = () =>
  M("Pike Hold", "20 s", 20, [
    "From a plank, walk your feet in and push your hips high.",
    "Arms straight, head between your arms, body in an upside-down V.",
    "Push the floor away and feel your shoulders working.",
    "Hold 20 seconds.",
  ]);
const inclinePushUp = () =>
  M("Incline Push-up", "8 slow reps", 30, [
    "Hands on a bench, table or wall, a little wider than your shoulders.",
    "Body in one straight line from head to heels.",
    "Lower your chest slowly, then push back up.",
    "Half effort: this is practice, not the workout.",
  ]);
const kneePushUp = () =>
  M("Knee Push-up", "6–8 slow reps", 30, [
    "Hands under your shoulders, knees on the floor.",
    "Body straight from knees to head.",
    "Lower your chest slowly, then push back up.",
    "Half effort: this is practice, not the workout.",
  ]);
const plankToDog = (
  name: string,
  dose: string,
  secs: number,
  pushUp: boolean,
) =>
  M(name, dose, secs, [
    "Start in a high plank: arms straight, hands under your shoulders, body in one line.",
    ...(pushUp ? ["Do one push-up (knees down is fine)."] : []),
    "Push the floor away and lift your hips up and back until your body makes an upside-down V. That is the Downward Dog.",
    "In the V, move your chest towards your legs and let your heels sink towards the floor. You feel it in your shoulders and the backs of your legs.",
    "Lower your hips back to the plank. Plank, V and back is one rep.",
  ]);
const jacks = () =>
  M("Jumping Jacks", "Step them for the first 20 s", 45, [
    "Step one foot out to the side while raising your arms, then step back in.",
    "Alternate sides for the first 20 seconds.",
    "Then jump both feet out and in, arms up and down.",
    "Land softly on the balls of your feet.",
  ]);

type Deck = Record<WorkoutGender, WarmUpMove[]>;

export const WARM_UPS: Record<DeckCategory, Deck> = {
  UpperBody: {
    male: [
      march(45),
      ...neck(40),
      armCircles(),
      elbows(30),
      wrists(45),
      openBook(),
      scapPushUp(false),
      inchworm("4 reps", 50),
      pikeHold(),
      inclinePushUp(),
    ],
    female: [
      march(45, "High Knees"),
      ...neck(40),
      armCircles(),
      elbows(30),
      wrists(45),
      catCow(),
      proneYTW(),
      scapPushUp(true),
      plankToDog("Plank to Downward Dog", "6 reps", 45, false),
      kneePushUp(),
    ],
  },
  LowerBody: {
    male: [
      march(60),
      ...neck(30, true),
      hipCircles(),
      legSwings(false, 80),
      hipHinge(),
      wgs(),
      latLunge(),
      ...ankles(),
      squat(),
    ],
    female: [
      march(45, "High Knees"),
      ...neck(30, true),
      hipCircles(),
      glutes(),
      clamshell(),
      hipHinge(),
      latLunge("4 per side", 45),
      balance("20 s per side", 45),
      ...ankles(),
      sumo(),
    ],
  },
  Core: {
    male: [
      march(45),
      ...neck(40),
      armCircles(),
      wrists(30, true),
      catCow(),
      hipCircles(30, 8),
      wgs(),
      deadBug(),
      birdDog(),
      sidePlank(),
    ],
    female: [
      march(45, "High Knees"),
      ...neck(40),
      armCircles(),
      wrists(30),
      catCow(),
      breathing(),
      deadBug(),
      birdDog(),
      sidePlank(),
      hollow(),
    ],
  },
  FullBody: {
    male: [
      march(60, "High Knee March → faster"),
      ...neck(40),
      armCircles(),
      elbows(20),
      wrists(30),
      inchworm("5 reps", 60),
      wgs(),
      legSwings(true, 50),
      ...ankles(40),
      squat(),
    ],
    female: [
      jacks(),
      ...neck(40),
      armCircles(),
      elbows(20),
      wrists(30),
      plankToDog("Push-up to Downward Dog", "5 reps", 50, true),
      glutes(40, false),
      balance("15 s per side", 35),
      breathing(),
      sumo(),
    ],
  },
};

export const warmUpSeconds = (moves: WarmUpMove[]) =>
  moves.reduce((s, m) => s + m.secs, 0);

export interface WarmUpTips {
  /** Before: what this warm-up prepares. */
  prepares: string;
  /** Before: one focus tip per gender. */
  focus: Record<WorkoutGender, { title: string; text: string }>;
  /** After: training tips for this deck. */
  training: string[];
}

export const WARM_UP_TIPS: Record<DeckCategory, WarmUpTips> = {
  UpperBody: {
    prepares:
      "Your shoulders, elbows and wrists carry every push-up, dip and pull-up. This warm-up takes them through their full range, then wakes up your shoulder blades.",
    focus: {
      male: {
        title: "Open your upper back",
        text: "Pike and handstand cards need your arms overhead. Take your time on the Open Book and the Pike Hold: they get your shoulders there safely.",
      },
      female: {
        title: "Stable shoulders first",
        text: "Control beats stretching. In the Lying Shoulder Raise and scapular push-ups, squeeze and hold: stable shoulder blades protect you on chin-ups and push-ups.",
      },
    },
    training: [
      "Push-ups: elbows about 45° from your body, not flared out to the sides.",
      "Full range: chest close to the floor, arms straight at the top.",
      "Pull-ups: start every rep from a still hang, shoulders pulled down.",
      "Wrists sore? Do push-ups on your fists or holding a bar.",
    ],
  },
  LowerBody: {
    prepares:
      "Hips, knees and ankles take every squat, lunge and jump. The first half loosens them; the second half switches on your glutes so your knees stay safe.",
    focus: {
      male: {
        title: "Hamstrings first",
        text: "Men strain their hamstrings far more often. Build your leg swings from small to big and keep the hip hinge slow. Never force the range.",
      },
      female: {
        title: "Knees follow your toes",
        text: "In every squat and lunge, keep your knees over your toes. It's the habit that protects your knees most, especially when you land from a jump.",
      },
    },
    training: [
      "Sit back into squats; heels stay on the floor.",
      "Lunges: front knee over the middle of your foot, torso tall.",
      "Land jumps softly and quietly, knees bent.",
      "Split squats: most of your weight on the front leg.",
    ],
  },
  Core: {
    prepares:
      "Your spine bends, twists and braces in this deck. The warm-up moves each part of your spine, then teaches your trunk to stay still while your arms and legs move.",
    focus: {
      male: {
        title: "Protect your neck",
        text: "Crunches and sit-ups pull on the neck. Hands lightly behind your head, eyes to the ceiling, and let your abs do the lifting.",
      },
      female: {
        title: "Breathe before you brace",
        text: "Breathe in, then gently lift your pelvic floor as you breathe out. Do it before dragon flags, V-ups and hanging raises.",
      },
    },
    training: [
      "Lower back stays pressed to the floor in hollow and leg-raise cards.",
      "Breathe out on the hard part. Never hold your breath.",
      "Slow and controlled beats fast and sloppy.",
      "Feel it in your lower back? Bend your knees to make it easier.",
    ],
  },
  FullBody: {
    prepares:
      "Burpees, jumps and crawls use every joint at once. This warm-up touches all of them, from your neck to your ankles, and builds the impact up gradually.",
    focus: {
      male: {
        title: "Build up the impact",
        text: "Start the march slow and finish it fast. Make your last squats quick: that primes your legs for the jump cards.",
      },
      female: {
        title: "Land softly",
        text: "Step the jumping jacks first, then jump. Before burpees and jumps, breathe out and gently lift your pelvic floor. Land quietly with soft knees.",
      },
    },
    training: [
      "Pace yourself: this deck is long. Start at about 70% effort.",
      "Burpees: step back instead of jumping when your form fades.",
      "Land every jump softly, knees bent.",
      "Rest when your form breaks, not only when you're tired.",
    ],
  },
};
