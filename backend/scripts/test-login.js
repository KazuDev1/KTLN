async function testLogin() {
  const res = await fetch('http://localhost:3000/api/v1/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin' })
  });
  console.log('Status:', res.status);
  const text = await res.text();
  console.log('Response:', text);
}
testLogin();
