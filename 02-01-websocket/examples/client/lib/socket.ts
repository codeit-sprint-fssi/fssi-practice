import { io } from "socket.io-client";

// 앱 전체에서 소켓 하나를 함께 쓰는 방식이에요.
// autoConnect: false로 만들어 두고, 필요한 컴포넌트에서 connect()를 불러요.
export const socket = io("http://localhost:4000", { autoConnect: false });
