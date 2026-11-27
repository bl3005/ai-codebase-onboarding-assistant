export async function api(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem('token');
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.code === 'UNAUTHORIZED') window.dispatchEvent(new Event('auth-expired'));
    throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status, code: data.code });
  }
  return data;
}
