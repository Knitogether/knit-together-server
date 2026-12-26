const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const redis = require("../config/redis");
const { initWebSocket } = require("./websocket/websocket");

const app = express();
const httpServer = http.createServer(app);

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/user");
const roomRoutes = require("./routes/room");
const connectDB = require("../config/db");
const cors = require("cors");
const { swaggerUi, swaggerDocs } = require("../swagger/swagger");


const PORT = Number(process.env.PORT || 8000);
require("dotenv").config();

app.use(express.json());

//MongoDB
connectDB();
//websocket
redis.connect().catch(() => console.error("Redis connection failed"));
app.locals.io = initWebSocket(httpServer);

// CORS 설정
app.use(
  cors({
    origin: ["https://knittogether.online"], // 허용할 출처 (프론트엔드 URL)
    methods: "GET,POST,PUT,DELETE,PATCH", // 허용할 HTTP 메서드
    credentials: true, // 쿠키 및 인증 정보 허용
  })
);

//swagger
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocs));

app.use(["/health", "/api"], (req, res, next) => {
  const ready = mongoose.connection.readyState === 1 && redis.status === "ready";
  if (!ready) return res.status(503).json({ status: "unavailable" });
  next();
});
app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/room", roomRoutes);

app.use((err, req, res, next) => {
  if (err instanceof require('multer').MulterError) {
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: 'Invalid upload' });
  }
  next(err);
});

httpServer.listen(PORT, process.env.HOST_BIND || "127.0.0.1", () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
