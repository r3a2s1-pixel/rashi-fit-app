import { cuesB } from "./cuesB.ts"

const hinge = (article: string) => `https://www.hingehealth.com/resources/articles/${article}/`
const strength = (exercise: string) => `https://www.muscleandstrength.com/exercises/${exercise}`
const exerciseDb = (id: string) => `https://github.com/yuhonas/free-exercise-db/blob/main/exercises/${id}.json`
const shoulderGuide = "https://orthoinfo.aaos.org/en/recovery/rotator-cuff-and-shoulder-conditioning-program/"

export const cuesA: Record<string, { cue: string; tip: string; muscles: string; sources: string[] }> = {
  // Back
  "w1-1": {
    cue: "Walk, cycle or row at an easy pace.",
    tip: "On the rower, drive with your legs before pulling the handle in.",
    muscles: "Legs and glutes",
    sources: [shoulderGuide, strength("concept-2-rowing-machine")],
  },
  "w1-2": {
    cue: "On all fours, round your back slowly, then let it arch gently.",
    tip: "Keep hands under shoulders and knees under hips.",
    muscles: "Back and abdominals",
    sources: [hinge("cat-cow")],
  },
  "w1-3": {
    cue: "Turn your chest to one side, follow with your eyes, then return.",
    tip: "Keep your hips still and rotate slowly through your upper back.",
    muscles: "Upper back and shoulders",
    sources: [strength("quadruped-extension-rotation")],
  },
  "w1-4": cuesB["w4-3"],
  "w1-5": {
    cue: "Hang still or gently draw your shoulder blades down and back up.",
    tip: "Use an overhand grip and keep your elbows straight.",
    muscles: "Lats and upper back",
    sources: [strength("pull-up"), exerciseDb("Scapular_Pull-Up")],
  },
  "w1-6": {
    cue: "Pull the bar down in front of you or row the handle to your stomach.",
    tip: "Keep your torso steady and let the weight return slowly.",
    muscles: "Lats, upper back and biceps",
    sources: [strength("lat-pull-down.html"), strength("seated-row.html")],
  },
  "s1-1": cuesB["s4-5"],
  "s1-2": {
    cue: "Reach to a steady support with one hand and shift your hips back.",
    tip: "Let your chest lower gently until you feel a pull along your side.",
    muscles: "Lats and shoulders",
    sources: [strength("rack-lat-stretch"), hinge("lat-stretches")],
  },
  "s1-3": {
    cue: "Sit with legs extended and lean forward slowly from the hips.",
    tip: "Take slow, deep breaths as you feel the backs of your thighs stretch.",
    muscles: "Hamstrings",
    sources: [
      hinge("seated-hamstring-stretch"),
      exerciseDb("Seated_Floor_Hamstring_Stretch"),
      "https://yoga-api-nzy4.onrender.com/v1/poses?id=30",
    ],
  },
  "s1-4": cuesB["s4-1"],
  "s1-5": cuesB["s6-1"],

  // Chest
  "w2-1": {
    cue: "Walk on the treadmill or pedal the bike at an easy pace.",
    tip: "Choose a pace that lets you speak comfortably.",
    muscles: "Legs and glutes",
    sources: [shoulderGuide, hinge("what-is-brisk-walking")],
  },
  "w2-2": {
    cue: "Extend both arms out to the sides and make small circles.",
    tip: "Gradually widen the circles while keeping your torso still.",
    muscles: "Shoulders and rotator cuff",
    sources: [hinge("dynamic-stretches"), strength("arm-circles")],
  },
  "w2-3": {
    cue: "Reach forward at chest height, then pull the band apart.",
    tip: "Keep your shoulders low as you draw your shoulder blades together.",
    muscles: "Upper back, rear deltoids and chest",
    sources: [hinge("band-pull-aparts")],
  },
  "w2-4": {
    cue: "With your back to the wall, slide your arms up and down.",
    tip: "Start with bent elbows and keep your shoulders relaxed.",
    muscles: "Shoulders and upper back",
    sources: [strength("scapular-wall-slide"), hinge("how-to-do-wall-angels")],
  },
  "w2-5": cuesB["w4-6"],
  "w2-6": {
    cue: "Hands on a stable bench, lower your chest toward it and press up.",
    tip: "Brace your core so your body moves as one straight line.",
    muscles: "Chest, shoulders and triceps",
    sources: [strength("incline-push-ups.html")],
  },
  "w2-7": {
    cue: "Lie on the bench, lower the bar to your chest and press it back up.",
    tip: "Use a spotter. Keep your shoulder blades together against the bench.",
    muscles: "Chest, shoulders and triceps",
    sources: [strength("barbell-bench-press.html")],
  },
  "s2-1": cuesB["s6-1"],
  "s2-2": {
    cue: "Place one palm on the wall behind you and gently turn away.",
    tip: "Keep your shoulder relaxed and your arm supported.",
    muscles: "Chest and front deltoids",
    sources: [hinge("deltoid-stretch")],
  },
  "s2-3": {
    cue: "Lie face down, palms beside your chest. Inhale and lift your chest.",
    tip: "Use your back muscles to lift gently. Breathe normally as you hold.",
    muscles: "Abdominals and back",
    sources: [
      "https://www.sanskrit.nic.in/uploads/CYP_2022/English.pdf",
      "https://www.webmd.com/back-pain/treatment-for-sciatica",
    ],
  },
  "s2-4": cuesB["s4-1"],
  "s2-5": {
    ...cuesB["s7-3"],
    muscles: "Front shoulders, chest and biceps",
  },

  // Legs
  "w3-1": {
    cue: "Walk briskly or pedal at a steady pace.",
    tip: "Keep the pace comfortable enough to talk.",
    muscles: "Legs and glutes",
    sources: [shoulderGuide, hinge("what-is-brisk-walking")],
  },
  "w3-2": {
    cue: "Hold a rail and swing one leg gently forward and back.",
    tip: "Stand tall and keep the swing within a comfortable range.",
    muscles: "Hamstrings and hip flexors",
    sources: [exerciseDb("Front_Leg_Raises")],
  },
  "w3-3": {
    cue: "Hold a rail. Swing one leg out, then across the standing leg.",
    tip: "Stay upright and widen the swing gradually.",
    muscles: "Inner and outer thighs",
    sources: [exerciseDb("Side_Leg_Raises")],
  },
  "w3-4": {
    cue: "Stand with feet wide and circle your hips.",
    tip: "Rest your hands on your hips. Repeat in the other direction.",
    muscles: "Outer hips and glutes",
    sources: ["https://www.webmd.com/fitness-exercise/benefits-calisthenics"],
  },
  "w3-5": {
    cue: "Bend your knees and sit back, then press through both feet to stand.",
    tip: "Start with your feet about shoulder-width apart.",
    muscles: "Quadriceps and glutes",
    sources: [strength("bodyweight-squat.html")],
  },
  "w3-6": {
    cue: "Step into a lunge, rise and step forward with the other leg.",
    tip: "Stay tall and look straight ahead as you move.",
    muscles: "Quadriceps, glutes and hamstrings",
    sources: [strength("bodyweight-walking-lunge.html")],
  },
  "w3-7": {
    cue: "Lie on your back, knees bent and feet flat. Lift your hips.",
    tip: "Press through both feet. Squeeze your glutes at the top, then lower.",
    muscles: "Glutes and hamstrings",
    sources: [hinge("bridge-exercise")],
  },
  "w3-8": {
    cue: "Rock your front knee forward over your foot, then ease back.",
    tip: "Keep your front heel down and your knee in line with your toes.",
    muscles: "Calves",
    sources: [strength("rocking-soleus-emphasis-ankle-mobilization")],
  },
  "s3-1": cuesB["s7-2"],
  "s3-2": {
    cue: "Place one heel forward, lift your toes and hinge from your hips.",
    tip: "Ease forward until you feel a stretch behind the front thigh.",
    muscles: "Hamstrings",
    sources: [hinge("hamstring-stretch")],
  },
  "s3-3": {
    cue: "Rest one ankle just above the opposite knee. Draw that thigh toward you.",
    tip: "Hold behind the uncrossed thigh and pull gently toward your chest.",
    muscles: "Glutes and piriformis",
    sources: [hinge("figure-four")],
  },
  "s3-4": cuesB["s7-5"],
  "s3-5": {
    cue: "Bend the front knee. Keep the back leg straight and the heel down.",
    tip: "Lean toward the wall with your rear heel on the floor.",
    muscles: "Calves",
    sources: ["https://www.nhs.uk/live-well/exercise/running-and-aerobic-exercises/how-to-stretch-after-exercising/"],
  },
}
