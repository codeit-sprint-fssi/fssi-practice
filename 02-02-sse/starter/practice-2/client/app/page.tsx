import NotificationBoard from "@/components/NotificationBoard";
import StudentPicker from "@/components/StudentPicker";
import { findStudent } from "@/lib/students";

// 주소의 ?student=s1 로 수강생을 정해요. 없으면 수강생 고르기 화면을 보여 줘요.
export default async function StudentPage({
  searchParams,
}: {
  searchParams: Promise<{ student?: string }>;
}) {
  const { student: studentId } = await searchParams;
  const student = findStudent(studentId);

  if (!student) return <StudentPicker />;
  // key: 다른 수강생으로 바꾸면 화면을 새로 그려서, 이전 수강생의 알림이 남지 않게 해요.
  return <NotificationBoard key={student.id} student={student} />;
}
