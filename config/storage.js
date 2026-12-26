const { HttpError } = require('../src/middlewares/http');
const { Storage } = require('@google-cloud/storage');
const multer = require('multer');
const { format } = require('util');
require('dotenv').config();

// Google Cloud Storage 설정
const storage = new Storage({
  projectId: 'knit-together-441608',
  keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS || '/home/ubuntu/.gcs/knit-together-441608-fda5ef597215.json', // 키 파일 경로
});

const bucket = storage.bucket('knit-together-bucket');

// Multer 설정
const uploadHandler = multer({
  storage: multer.memoryStorage(), // 메모리에 임시 저장
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB 제한
});

// 파일 업로드 함수
function imageType(data) {
  const hex = data.subarray(0, 12).toString('hex');
  if (hex.startsWith('ffd8ff')) return 'jpeg';
  if (hex.startsWith('89504e470d0a1a0a')) return 'png';
  if (/^47494638(37|39)61/.test(hex)) return 'gif';
  if (/^52494646.{8}57454250/.test(hex)) return 'webp';
  throw new HttpError(400, 'Unsupported image');
}

const uploadToGCS = (file, folder) => {
  const type = imageType(file.buffer);
  if (file.mimetype !== 'image/' + type) throw new HttpError(400, 'Image type mismatch');
  return new Promise((resolve, reject) => {
    const blob = bucket.file(`${folder}/${require('node:crypto').randomUUID()}.${type}`);
    const blobStream = blob.createWriteStream({
      resumable: false,
      contentType: file.mimetype,
    });

    blobStream.on('error', (err) => reject(err));
    blobStream.on('finish', () => {
      const publicUrl = format(`https://storage.googleapis.com/${bucket.name}/${blob.name}`);
      resolve(publicUrl);
    });

    blobStream.end(file.buffer);
  });
};

module.exports = { uploadHandler, uploadToGCS, imageType };
