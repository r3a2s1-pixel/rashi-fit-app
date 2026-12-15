const hinge = (article: string) => `https://www.hingehealth.com/resources/articles/${article}/`
const exerciseDB = (id: string) => `https://github.com/yuhonas/free-exercise-db/blob/main/exercises/${id}.json`
const aaos = "https://orthoinfo.aaos.org/en/recovery/rotator-cuff-and-shoulder-conditioning-program/"

const lightCardio = {
  cue: "March in place and swing your arms in time with your steps.",
  tip: "Keep your elbows bent and your hands relaxed.",
  muscles: "Legs and core",
  sources: [
    "https://www.nhs.uk/live-well/exercise/running-and-aerobic-exercises/how-to-warm-up-before-exercising/",
    hinge("what-is-brisk-walking"),
  ],
}

const armCircles = {
  cue: "Reach both arms out to the sides and draw small, slow circles.",
  tip: "Keep your arms straight at shoulder height and breathe evenly.",
  muscles: "Shoulders and upper back",
  sources: [
    "https://www.webmd.com/fitness-exercise/cm/how-to-do-an-upper-body-workout-with-no-equipment",
    "https://www.spotebi.com/exercise-guide/arm-circles/",
  ],
}

const crossBody = {
  cue: "Hold your upper arm and gently draw it across your chest.",
  tip: "Relax your shoulders and keep pressure off your elbow.",
  muscles: "Rear deltoids",
  sources: [aaos],
}

const elbowBends = {
  cue: "Bend your elbows to bring your hands up, then straighten slowly.",
  tip: "Keep your elbows at your sides and avoid swinging.",
  muscles: "Biceps and triceps",
  sources: [aaos],
}

const childPose = {
  cue: "Kneel, ease your hips toward your heels and reach forward.",
  tip: "Relax your head and chest toward the floor. Breathe slowly.",
  muscles: "Back, shoulders and glutes",
  sources: [hinge("childs-pose"), hinge("lat-stretches")],
}

export const cuesB: Record<string, { cue: string; tip: string; muscles: string; sources: string[] }> = {
  // Shoulders
  "w4-1": lightCardio,
  "w4-2": armCircles,
  "w4-3": {
    cue: "Hold the band at chest height and spread your arms wide.",
    tip: "Keep your elbows straight and your shoulders down.",
    muscles: "Rear deltoids and upper back",
    sources: [hinge("band-pull-aparts")],
  },
  "w4-4": {
    cue: "With your back to the wall, slide your arms up and down.",
    tip: "Start with hands near head height. Avoid shrugging as you reach.",
    muscles: "Shoulders and upper back",
    sources: [hinge("how-to-do-wall-angels")],
  },
  "w4-5": {
    cue: "Grip wide. Sweep overhead as far as comfortable, then return.",
    tip: "Start with the band or PVC pipe in front. Keep your arms nearly straight and never force the reach.",
    muscles: "Shoulders and chest",
    sources: [
      "https://musclewiki.com/stretches/male/shoulders/pole-rotation",
      exerciseDB("Round_The_World_Shoulder_Stretch"),
    ],
  },
  "w4-6": {
    cue: "In a high plank, push the floor away, then ease back.",
    tip: "Keep your elbows straight as your shoulder blades glide apart.",
    muscles: "Serratus anterior",
    sources: [hinge("scapular-stabilization-exercises")],
  },
  "w4-7": {
    cue: "Press up from shoulder height. Lower the dumbbells slowly.",
    tip: "Stand tall with palms forward. Brace your core and exhale as you press.",
    muscles: "Shoulders and triceps",
    sources: [
      "https://musclewiki.com/dumbbells/male/shoulders/dumbbell-overhead-press",
      exerciseDB("Dumbbell_Shoulder_Press"),
    ],
  },
  "s4-1": crossBody,
  "s4-2": {
    cue: "Reach overhead and bend your elbow to touch your upper back.",
    tip: "Use your other hand to gently guide the elbow toward your head.",
    muscles: "Triceps",
    sources: [hinge("shoulder-mobility-exercises")],
  },
  "s4-3": {
    cue: "Rest one palm on the doorframe and turn gently away.",
    tip: "Keep that shoulder away from your ear.",
    muscles: "Front deltoids and chest",
    sources: [hinge("deltoid-stretch")],
  },
  "s4-4": {
    cue: "Slowly tilt your head, bringing your ear toward your shoulder.",
    tip: "Start upright and return to centre before changing sides.",
    muscles: "Upper trapezius",
    sources: [hinge("trapezius-pain-exercises")],
  },
  "s4-5": childPose,

  // Biceps
  "w5-1": lightCardio,
  "w5-2": armCircles,
  "w5-3": {
    cue: "Keep your forearms still. Circle both hands at the wrists.",
    tip: "Reach forward with both fists and breathe normally.",
    muscles: "Forearms",
    sources: [
      "https://www.webmd.com/pain-management/carpal-tunnel/best-exercises-carpal-tunnel",
      "https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/catalogue/exercises/1428.json",
      exerciseDB("Wrist_Circles"),
    ],
  },
  "w5-4": elbowBends,
  "w5-5": {
    cue: "Curl the band toward your shoulders, then lower slowly.",
    tip: "Keep your elbows close to your sides as the band tightens.",
    muscles: "Biceps and brachialis",
    sources: [hinge("resistance-band-exercises"), aaos],
  },
  "w5-6": {
    cue: "With palms facing each other, curl up toward your shoulders.",
    tip: "Keep your upper arms still as you lower your hands slowly.",
    muscles: "Biceps and brachialis",
    sources: [exerciseDB("Hammer_Curls"), aaos],
  },
  "w5-7": {
    cue: "Curl light dumbbells toward your shoulders, then lower slowly.",
    tip: "Stand tall and keep your elbows close to your sides.",
    muscles: "Biceps and brachialis",
    sources: [aaos],
  },
  "s5-1": {
    cue: "Reach back, place your palm on a wall and turn gently away.",
    tip: "Keep the shoulder of your extended arm relaxed.",
    muscles: "Biceps and chest",
    sources: [hinge("bicep-stretch")],
  },
  "s5-2": {
    cue: "Extend your arm, palm forward, and point your fingers up.",
    tip: "Keep your elbow straight. Gently draw the palm toward you.",
    muscles: "Wrist flexors",
    sources: [hinge("forearm-stretches"), hinge("wrist-flexor-stretch")],
  },
  "s5-3": {
    cue: "Reach forward, palm down. Point your fingers toward the floor.",
    tip: "Gently press the back of your hand with your other hand.",
    muscles: "Wrist extensors",
    sources: [hinge("forearm-stretches")],
  },
  "s5-4": crossBody,

  // Triceps
  "w6-1": lightCardio,
  "w6-2": armCircles,
  "w6-3": {
    cue: "Press the band down by straightening your elbows, then ease up.",
    tip: "Keep your upper arms still against your ribs.",
    muscles: "Triceps",
    sources: [hinge("banded-tricep-extension"), exerciseDB("Triceps_Pushdown_-_Rope_Attachment")],
  },
  "w6-4": {
    cue: "Lower the weight behind your head, then straighten your elbows.",
    tip: "Brace your core to keep your back from arching.",
    muscles: "Triceps",
    sources: [aaos],
  },
  "w6-5": elbowBends,
  "w6-6": {
    cue: "Straighten your elbows to press down. Return slowly.",
    tip: "Keep your upper arms still at your sides. Move only your forearms.",
    muscles: "Triceps",
    sources: [
      "https://musclewiki.com/cables/male/triceps/cable-rope-pushdown",
      exerciseDB("Triceps_Pushdown_-_Rope_Attachment"),
    ],
  },
  "s6-1": {
    cue: "Brace both forearms on the doorframe and step gently through.",
    tip: "Bend your elbows at chest height. Move your hips and chest together.",
    muscles: "Chest and front deltoids",
    sources: [hinge("deltoid-stretch")],
  },
  "s6-2": {
    cue: "Reach one arm overhead and lean gently to the opposite side.",
    tip: "Keep your weight even on both feet and your knees slightly bent.",
    muscles: "Lats and obliques",
    sources: [exerciseDB("Standing_Lateral_Stretch"), exerciseDB("Overhead_Stretch"), hinge("lat-stretches")],
  },

  // Rest & Recovery
  "w7-1": {
    cue: "Walk at an easy pace and let your arms swing naturally.",
    tip: "Look ahead and roll through each step from heel to toe.",
    muscles: "Legs and core",
    sources: [hinge("what-is-brisk-walking")],
  },
  "w7-2": {
    cue: "Roll slowly over different muscles, such as your upper back.",
    tip: "Keep pressure light. Avoid rolling over bones and joints.",
    muscles: "Upper back, glutes and legs",
    sources: [hinge("how-to-use-a-foam-roller")],
  },
  "s7-1": {
    cue: "Sit with one leg extended and lean forward from your hips.",
    tip: "Rest your heel on the floor and breathe deeply.",
    muscles: "Hamstrings",
    sources: [hinge("seated-hamstring-stretch"), exerciseDB("Seated_Floor_Hamstring_Stretch")],
  },
  "s7-2": {
    cue: "Stand tall, hold your ankle and ease your heel toward your glutes.",
    tip: "Hold a sturdy support with your free hand for balance.",
    muscles: "Quadriceps",
    sources: [hinge("quad-stretch")],
  },
  "s7-3": {
    cue: "Clasp your hands behind your back and reach gently away.",
    tip: "Let your shoulders draw back as your arms straighten.",
    muscles: "Chest and biceps",
    sources: [hinge("bicep-stretch"), exerciseDB("Standing_Biceps_Stretch")],
  },
  "s7-4": childPose,
  "s7-5": {
    cue: "Kneel on one knee, tuck your hips and shift gently forward.",
    tip: "Keep your torso upright and your front foot flat.",
    muscles: "Hip flexors",
    sources: [hinge("kneeling-hip-flexor-stretch")],
  },
}
