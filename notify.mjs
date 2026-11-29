// 댓글 알림 보내기: comments 중 아직 알림 안 보낸 것(notified == false)을 찾아
// '@이름'으로 불린 사람 폰(pushTokens/{이메일}.token)에 알림을 보내고 notified = true로 바꿔요.
// GitHub Actions가 5분마다 실행해요. 서비스 계정 열쇠는 GitHub 비밀값(FIREBASE_SA)에만 있어요.
// ※ 공개 저장소라 기록(로그)에 이메일·댓글 내용을 절대 찍지 않아요. 개수만 찍어요.
import admin from 'firebase-admin';

const sa = JSON.parse(process.env.FIREBASE_SA ?? '{}');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const DAY = 24 * 60 * 60 * 1000;
const snap = await db.collection('comments').where('notified', '==', false).limit(100).get();
let sent = 0;
let skipped = 0;
for (const d of snap.docs) {
  const c = d.data();
  const created = c.createdAt?.toDate?.() ?? new Date();
  const fresh = Date.now() - created.getTime() < DAY; // 하루 지난 건 알림 없이 넘겨요
  const to = (c.mentions ?? []).filter((e) => e !== c.createdBy);
  if (fresh && !c.hidden) {
    const from = (await db.doc(`pushTokens/${c.createdBy}`).get()).data()?.name || '상대방';
    for (const email of to) {
      const token = (await db.doc(`pushTokens/${email}`).get()).data()?.token;
      if (!token) {
        skipped++;
        continue;
      }
      try {
        await admin.messaging().send({
          token,
          notification: {
            title: `💬 ${from}가 불렀어요`,
            body: `[${c.title || '댓글'}] ${c.text}`.slice(0, 200),
          },
          android: { priority: 'high', notification: { sound: 'default' } },
        });
        sent++;
      } catch (e) {
        skipped++;
        console.log('보내기 실패:', e.code ?? 'unknown');
      }
    }
  }
  await d.ref.update({ notified: true });
}
console.log(`확인 ${snap.size}개 · 보냄 ${sent}개 · 못 보냄 ${skipped}개`);
process.exit(0);
