import 'dotenv/config';
import { createConnection } from 'mongoose';

async function clearRateLimits() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/p2p_lending';
  console.info('Đang kết nối MongoDB để xóa Rate Limit...');
  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME || 'p2p_lending',
  }).asPromise();

  const db = connection.db;
  if (!db) {
    console.error('Không kết nối được MongoDB');
    process.exit(1);
  }

  // 1. Xóa toàn bộ bản ghi Rate Limit (Login, OTP, Password Reset...)
  const rateLimitResult = await db.collection('security_rate_limits').deleteMany({});
  console.info(`✓ Đã xóa ${rateLimitResult.deletedCount} bản ghi trong 'security_rate_limits'.`);

  // 2. Mở khóa OTP credentials nếu có tài khoản bị khóa tạm thời
  const otpResult = await db.collection('smart_otp_credentials').updateMany(
    { lockedUntil: { $ne: null } },
    { $set: { lockedUntil: null, failedAttempts: 0 } }
  );
  if (otpResult.matchedCount > 0) {
    console.info(`✓ Đã mở khóa ${otpResult.modifiedCount} Smart OTP credentials.`);
  }

  // 3. Mở khóa mã PIN giao dịch trên users nếu có
  const userResult = await db.collection('users').updateMany(
    { transactionPinLockedUntil: { $ne: null } },
    { $set: { transactionPinLockedUntil: null, failedTransactionPinAttempts: 0 } }
  );
  if (userResult.matchedCount > 0) {
    console.info(`✓ Đã mở khóa PIN giao dịch cho ${userResult.modifiedCount} tài khoản.`);
  }

  await connection.close();
  console.info('Hoàn tất! Bạn có thể đăng nhập lại bình thường.');
}

clearRateLimits().catch((err) => {
  console.error('Lỗi khi xóa rate limit:', err);
  process.exit(1);
});
