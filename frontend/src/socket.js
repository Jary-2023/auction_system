import io from 'socket.io-client';

const socket = io('http://localhost:3001');

function ensureUserId() {
	let userId = localStorage.getItem('userId');
	if (!userId) {
		userId = `u_${Math.random().toString(36).slice(2, 10)}`;
		localStorage.setItem('userId', userId);
	}
	return userId;
}

socket.on('connect', () => {
	const userId = ensureUserId();
	socket.emit('user_login', userId);
});

export default socket;