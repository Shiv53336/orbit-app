const p = JSON.parse(localStorage.getItem("orbit.v1.prefs") || "{}"); delete p.theme; localStorage.setItem("orbit.v1.prefs", JSON.stringify(p)); location.reload(); return p;
