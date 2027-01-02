## 2027-01-01 ✅ Oaks grow back over game days and give logs by age

Untouched oaks start full grown. After a cut, small oaks take three game days and give one log at maturity. Middle and kit oaks take five days and give one log at 60%, two at 80% and three at maturity. Great oaks take seven days and give two, three and five logs at those ages. Younger trees refuse the axe.

The numbers live in the oak rows under `content/core/resources/`. A day is `params.day_length_ms`. The kernel keeps `readyAt` as the time of full growth and the historical timing for unmarked actions in old logs.

The server stamps the growth rule on every step of a sign-up opening, so a phone cannot leave it out. Accepted: an opening begun before kernel 0.77.0 that felled an oak starts the account fresh (an opening lives one hour).
