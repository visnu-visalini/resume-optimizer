const functions = require("firebase-functions");
const admin = require("firebase-admin");
const { PDFDocument, StandardFonts } = require("pdf-lib");

// Initialize Firebase Admin SDK
admin.initializeApp();
const db = admin.firestore();
const bucket = admin.storage().bucket();

// Convert skill percentage to level
function getSkillLevel(percent) {
  if (percent <= 30) return "Beginner";
  if (percent <= 70) return "Intermediate";
  return "Advanced";
}


exports.processResume = functions.https.onRequest(async (req, res) => {
  try {
    const { jobRoleId, skills } = req.body;

    if (!jobRoleId || !Array.isArray(skills)) {
      return res.status(400).json({ error: "Missing inputs" });
    }

    // Fetch job role data
    const roleSnap = await db.collection("job_roles").doc(jobRoleId).get();
    if (!roleSnap.exists) {
      return res.status(404).json({ error: "Job role not found" });
    }

    const role = roleSnap.data();

    // Convert skill percentage to level
    const enrichedSkills = skills.map(s => ({
      name: s.name,
      percent: Number(s.percent || 0),
      level: getSkillLevel(Number(s.percent || 0))
    }));

    // Filter relevant skills
    const filteredSkills = enrichedSkills.filter(s =>
      role.requiredSkills.includes(s.name) ||
      role.optionalSkills.includes(s.name)
    );

    // Missing required skills
    const skillMap = new Map(enrichedSkills.map(s => [s.name, s.percent]));
    const missingRequired = role.requiredSkills.filter(
      rs => (skillMap.get(rs) || 0) < 30
    );

    return res.json({
      roleTitle: role.title,
      filteredSkills,
      recommendations: {
        missingRequiredSkills: missingRequired,
        courses: role.courses
      }
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Internal server error" });
  }
});



exports.generatePdf = functions.https.onCall(async (data, context) => {
 // if (!context.auth) throw new functions.https.HttpsError("unauthenticated", "Login required");

  const uid = context.auth.uid;
  const { resume } = data;
  if (!resume) throw new functions.https.HttpsError("invalid-argument", "Missing resume");

  // 1) Create PDF document
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  let y = 800;

  const draw = (text, size = 12) => {
    page.drawText(String(text).slice(0, 120), { x: 50, y, size, font });
    y -= size + 8;
  };

  draw(resume.name || "Resume", 18);
  draw(resume.email || "");
  draw(resume.phone || "");
  y -= 10;

  draw("Target Role:", 12);
  draw(resume.roleTitle || "", 12);
  y -= 10;

  draw("Skills:", 12);
  (resume.skills || []).forEach(s =>
    draw(`- ${s.name} (${s.level}, ${s.percent}%)`, 11)
  );
  y -= 10;

  draw("Projects:", 12);
  (resume.projects || []).forEach(p => draw(`- ${p}`, 11));

  // 2) Save PDF to buffer
  const pdfBytes = await pdfDoc.save();

  // 3) Upload PDF to Firebase Storage
  const filePath = `resumes/${uid}/${Date.now()}.pdf`;
  const file = bucket.file(filePath);
  await file.save(Buffer.from(pdfBytes), {
    contentType: "application/pdf",
    metadata: { cacheControl: "public,max-age=3600" }
  });

  // 4) Get signed URL (download link)
  const [url] = await file.getSignedUrl({
    action: "read",
    expires: Date.now() + 1000 * 60 * 60 // 1 hour
  });

  return { pdfUrl: url, filePath };
});
