const frenchQuizId = ObjectId("6acc16b0297ffa5fb03baa7d");

// Locate the "Dessiner des BD" topic under the French quiz
const bdTopic = db.topics.findOne({
  quiz: frenchQuizId,
  subject: "french",
  title: "Dessiner des BD"
});

if (!bdTopic) {
  throw new Error('Topic "Dessiner des BD" not found for subject "french".');
}

// Replace these placeholder URLs with verified URLs from your uploadedimages / media host
const imagesByTheme = {
  toolsAndColor: "https://example.com/images/rabbit-drawing-tools-pencil-eraser-colors.jpg",
  sketchAndContours: "https://example.com/images/rabbit-sketch-outline-contours.jpg",
  shapesAndLines: "https://example.com/images/rabbit-construction-circles-curves-lines.jpg",
  earsAndWhiskers: "https://example.com/images/rabbit-head-ears-whiskers-cheeks.jpg",
  legsAndFur: "https://example.com/images/rabbit-hind-legs-fur-texture.jpg"
};

const updates = [
  // 1. crayon à papier
  {
    matchGap: "{crayon à papier}",
    imageUrl: imagesByTheme.toolsAndColor
  },
  // 2. gomme
  {
    matchGap: "{gomme}",
    imageUrl: imagesByTheme.toolsAndColor
  },
  // 3. esquisser
  {
    matchGap: "{esquisser}",
    imageUrl: imagesByTheme.sketchAndContours
  },
  // 4. contours
  {
    matchGap: "{contours}",
    imageUrl: imagesByTheme.sketchAndContours
  },
  // 5. colorier
  {
    matchGap: "{colorier}",
    imageUrl: imagesByTheme.toolsAndColor
  },
  // 6. cercles
  {
    matchGap: "{cercles}",
    imageUrl: imagesByTheme.shapesAndLines
  },
  // 7. demi-cercle (queue)
  {
    matchGap: "{demi-cercle}",
    imageUrl: imagesByTheme.shapesAndLines
  },
  // 8. triangle inversé (nez)
  {
    matchGap: "{triangle inversé}",
    imageUrl: imagesByTheme.earsAndWhiskers
  },
  // 9. ligne courbe (visage)
  {
    matchGap: "{ligne courbe}",
    imageUrl: imagesByTheme.shapesAndLines
  },
  // 10. traits obliques (aspect velu)
  {
    matchGap: "{traits obliques}",
    imageUrl: imagesByTheme.legsAndFur
  },
  // 11. oreilles
  {
    matchGap: "{oreilles}",
    imageUrl: imagesByTheme.earsAndWhiskers
  },
  // 12. moustaches
  {
    matchGap: "{moustaches}",
    imageUrl: imagesByTheme.earsAndWhiskers
  },
  // 13. joues
  {
    matchGap: "{joues}",
    imageUrl: imagesByTheme.earsAndWhiskers
  },
  // 14. pattes postérieures
  {
    matchGap: "{pattes postérieures}",
    imageUrl: imagesByTheme.legsAndFur
  },
  // 15. fourrure
  {
    matchGap: "{fourrure}",
    imageUrl: imagesByTheme.legsAndFur
  }
];

let totalModified = 0;

for (const item of updates) {
  const res = db.exercises.updateMany(
    {
      topic: bdTopic._id,
      subject: "french",
      gapText: { $regex: item.matchGap.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") }
    },
    {
      $set: {
        imageUrl: item.imageUrl,
        updatedAt: new Date()
      }
    }
  );
  totalModified += res.modifiedCount;
}

print(`Updated ${totalModified} exercise documents in topic "${bdTopic.title}".`);