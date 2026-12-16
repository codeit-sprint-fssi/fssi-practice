import ChatRoom from "@/components/ChatRoom";
import StudentPicker from "@/components/StudentPicker";
import { findStudent } from "@/lib/students";

// 주소의 ?student=s1 로 수강생을 정해요. 없으면 수강생 고르기 화면을 보여 줘요.
export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ student?: string }>;
}) {
  const { student: studentId } = await searchParams;
  const student = findStudent(studentId);

  if (!student) return <StudentPicker />;
  return <ChatRoom student={student} />;
}
