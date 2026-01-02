import fetch from "node-fetch";

const response = await fetch(
  "http://127.0.0.1:5001/resume-optimizer-c79aa/us-central1/processResume",
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      jobRoleId: "data_analyst",
      skills: [
        { name: "Python", percent: 60 },
        { name: "React", percent: 80 }
      ]
    })
  }
);

const data = await response.json();
console.log(data);
