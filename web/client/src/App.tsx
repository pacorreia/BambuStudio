import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

interface Job {
  id: string;
  state: "queued" | "running" | "done" | "error";
  progress: number;
  printer: string;
  inputName: string;
  error?: string;
}

const PRINTERS = ["Bambu Lab P1S", "Bambu Lab X1 Carbon", "Bambu Lab A1", "Bambu Lab A1 mini"];
const FILAMENTS = ["Bambu PLA Basic", "Bambu PETG Basic", "Bambu ABS", "eSun PLA+"];

export function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [printer, setPrinter] = useState(PRINTERS[0]);
  const [filament, setFilament] = useState(FILAMENTS[0]);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const t = setInterval(
      () => fetch("/api/jobs").then((r) => r.json()).then(setJobs).catch(() => {}),
      2000,
    );
    return () => clearInterval(t);
  }, []);

  // 3D preview of the picked STL
  useEffect(() => {
    if (!file || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111417);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 5000);
    camera.position.set(120, 120, 120);
    const controls = new OrbitControls(camera, canvas);
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(100, 200, 100);
    scene.add(dir);
    const grid = new THREE.GridHelper(300, 15, 0x333a40, 0x22272b);
    scene.add(grid);

    let raf = 0;
    let mesh: THREE.Mesh | null = null;
    file.arrayBuffer().then((buf) => {
      const geo = new STLLoader().parse(buf);
      geo.computeBoundingSphere();
      geo.center();
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x4da3ff }));
      scene.add(mesh);
    });

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      renderer.dispose();
    };
  }, [file]);

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("printer", printer);
    fd.append("filament", filament);
    await fetch("/api/slice", { method: "POST", body: fd });
    setBusy(false);
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "380px 1fr", gap: 16, padding: 16, height: "100vh", boxSizing: "border-box", background: "#0d1013", color: "#e6e8ea", font: "14px system-ui" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, overflow: "auto" }}>
        <h2 style={{ margin: 0 }}>Bambu Web Slicer</h2>
        <input type="file" accept=".stl,.3mf,.obj" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <select value={printer} onChange={(e) => setPrinter(e.target.value)}>
          {PRINTERS.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select value={filament} onChange={(e) => setFilament(e.target.value)}>
          {FILAMENTS.map((f) => <option key={f}>{f}</option>)}
        </select>
        <button onClick={submit} disabled={!file || busy} style={btn}>
          {busy ? "Uploading…" : "Slice"}
        </button>
        <h3 style={{ margin: "8px 0 0" }}>Jobs</h3>
        {jobs.map((j) => (
          <div key={j.id} style={{ border: "1px solid #2a3138", borderRadius: 8, padding: 8 }}>
            <div>{j.inputName} · {j.printer}</div>
            <div style={{ opacity: 0.7 }}>{j.state}{j.state === "running" ? ` ${j.progress}%` : ""}{j.error ? ` — ${j.error}` : ""}</div>
            {j.state === "done" && (
              <div style={{ marginTop: 4 }}>
                <a href={`/api/jobs/${j.id}/gcode?plate=1`} style={link}>G-code</a>
              </div>
            )}
          </div>
        ))}
      </div>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", borderRadius: 12 }} />
    </div>
  );
}

const btn: React.CSSProperties = { padding: "8px 12px", borderRadius: 8, border: "none", background: "#2e7df6", color: "white", cursor: "pointer" };
const link: React.CSSProperties = { color: "#6db3ff" };