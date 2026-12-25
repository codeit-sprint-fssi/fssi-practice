import { CLASSROOMS, STUDENTS } from "@/lib/students";

// 로그인 대신 예시 수강생 중 한 명을 골라요. 탭마다 다른 수강생을 고르면 여러 사람처럼 알림을 받을 수 있어요.
export default function StudentPicker() {
  return (
    <section className="card">
      <h2>누구로 알림을 받을까요?</h2>
      <p className="muted">탭을 여러 개 열고 서로 다른 수강생으로 입장해 보세요.</p>
      <div className="picker">
        {CLASSROOMS.map((classroom) => (
          <div key={classroom.id} className="picker-group">
            <h3>{classroom.name}</h3>
            {STUDENTS.filter((student) => student.classId === classroom.id).map((student) => (
              <a key={student.id} href={`/?student=${student.id}`} className="picker-item">
                {student.name}
              </a>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
