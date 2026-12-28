# 무무토리 대화

사장님과 총괄이 이야기하는 휴대폰 앱(홈 화면에 까는 웹앱). https://gustnel1122-pixel.github.io/mumutori-talk/

- 이 저장소는 공개다. 대화 내용 · 사진 · 메일 주소 · 열쇠 · 매출 · 원가를 넣지 않는다.
- 글과 사진은 운영 데이터베이스(`hub/talk`, `hub/talkPhotos`)에 있고, 로그인한 운영 계정만 읽고 쓴다(서버 규칙).
- 폰 알림은 운영홈 앱이 받아서 이 앱을 연다(`mumutori-dashboard/firebase-messaging-sw.js`).
- PC 쪽 프로그램: `mumutori-auto/keeper/programs/talk.py`.
- `vendor/`의 Firebase 도구는 12.19.0 고정, 로그인 코드는 운영홈과 같은 파일이다.
