;; MatchingEngine Smart Contract
;; This contract handles the core matching logic for mentors and mentees in a decentralized mentoring platform.
;; It integrates with other contracts like UserRegistry, SkillCatalog, ReputationTracker, and CredentialVerifier via traits.
;; For simplicity in this standalone version, we'll define internal maps, but in full deployment, use traits.

;; Traits (assuming dependencies)
;; (define-trait user-registry-trait
;;   (
;;     (get-user-role (principal) (response (optional {role: (string-ascii 10)}) uint))
;;     (get-user-profile (principal) (response (optional {skills: (list 10 (string-utf8 50)), preferences: (string-utf8 200)}) uint))
;;   )
;; )

;; (define-trait credential-verifier-trait
;;   (
;;     (is-verified-mentor (principal) (response bool uint))
;;   )
;; )

;; (define-trait reputation-tracker-trait
;;   (
;;     (get-reputation-score (principal) (response uint uint))
;;   )
;; )

;; (define-trait skill-catalog-trait
;;   (
;;     (get-skill-id ((string-utf8 50)) (response (optional uint) uint))
;;   )
;; )

;; For this standalone contract, we'll use internal maps to simulate dependencies.

;; Constants
(define-constant ERR_NOT_AUTHORIZED u100)
(define-constant ERR_INVALID_ROLE u101)
(define-constant ERR_NOT_VERIFIED u102)
(define-constant ERR_NO_AVAILABILITY u103)
(define-constant ERR_MATCH_EXISTS u104)
(define-constant ERR_INVALID_REQUEST u105)
(define-constant ERR_MATCH_NOT_FOUND u106)
(define-constant ERR_INSUFFICIENT_REPUTATION u107)
(define-constant ERR_INVALID_SKILL u108)
(define-constant ERR_MATCH_EXPIRED u109)
(define-constant ERR_ALREADY_MATCHED u110)
(define-constant MAX_SKILLS u10)
(define-constant MIN_REPUTATION_THRESHOLD u50)
(define-constant MATCH_EXPIRY_BLOCKS u144) ;; ~1 day in Stacks

;; Data Maps
(define-map mentor-availability
  { mentor: principal }
  {
    available: bool,
    time-slots: (list 5 uint), ;; block heights or simplified slots
    max-mentees: uint,
    current-mentees: uint,
    preferred-skills: (list MAX_SKILLS uint) ;; skill IDs
  }
)

(define-map mentee-requests
  { mentee: principal }
  {
    requested-skills: (list MAX_SKILLS uint),
    preferences: (string-utf8 200),
    min-mentor-reputation: uint,
    requested-at: uint,
    active: bool
  }
)

(define-map matches
  { match-id: uint }
  {
    mentor: principal,
    mentee: principal,
    skills-matched: (list MAX_SKILLS uint),
    score: uint,
    created-at: uint,
    status: (string-ascii 20), ;; "pending", "accepted", "rejected", "completed"
    expiry: uint
  }
)

(define-map user-matches
  { user: principal }
  { match-ids: (list 20 uint) }
)

(define-map skill-scores
  { skill-id: uint }
  { weight: uint } ;; For matching algorithm
)

;; Variables
(define-data-var last-match-id uint u0)
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)

;; Private Functions
(define-private (calculate-match-score (mentee-skills (list MAX_SKILLS uint)) (mentor-skills (list MAX_SKILLS uint)) (mentor-rep uint))
  (let
    (
      (common-skills (filter skill-match mentee-skills))
      (skill-count (len common-skills))
      (base-score (* skill-count u10))
      (rep-bonus (/ mentor-rep u10))
    )
    (fold add-skill-weight common-skills (+ base-score rep-bonus))
  )
)

(define-private (skill-match (skill uint))
  true ;; Placeholder; in real, check if in mentor-skills
)

(define-private (add-skill-weight (skill uint) (acc uint))
  (let ((weight (default-to u1 (get weight (map-get? skill-scores {skill-id: skill})))))
    (+ acc weight)
  )
)

(define-private (is-mentor (user principal))
  true ;; Simulate UserRegistry check
)

(define-private (is-mentee (user principal))
  true ;; Simulate
)

(define-private (is-verified-mentor (mentor principal))
  true ;; Simulate CredentialVerifier
)

(define-private (get-reputation (user principal))
  u100 ;; Simulate ReputationTracker
)

;; Public Functions
(define-public (set-mentor-availability (available bool) (time-slots (list 5 uint)) (max-mentees uint) (preferred-skills (list MAX_SKILLS uint)))
  (let
    (
      (caller tx-sender)
    )
    (asserts! (not (var-get paused)) (err ERR_NOT_AUTHORIZED))
    (asserts! (is-mentor caller) (err ERR_INVALID_ROLE))
    (asserts! (is-verified-mentor caller) (err ERR_NOT_VERIFIED))
    (asserts! (> max-mentees u0) (err ERR_INVALID_REQUEST))
    (map-set mentor-availability
      { mentor: caller }
      {
        available: available,
        time-slots: time-slots,
        max-mentees: max-mentees,
        current-mentees: (default-to u0 (get current-mentees (map-get? mentor-availability {mentor: caller}))),
        preferred-skills: preferred-skills
      }
    )
    (ok true)
  )
)

(define-public (submit-mentee-request (requested-skills (list MAX_SKILLS uint)) (preferences (string-utf8 200)) (min-reputation uint))
  (let
    (
      (caller tx-sender)
      (existing (map-get? mentee-requests {mentee: caller}))
    )
    (asserts! (not (var-get paused)) (err ERR_NOT_AUTHORIZED))
    (asserts! (is-mentee caller) (err ERR_INVALID_ROLE))
    (asserts! (is-none existing) (err ERR_MATCH_EXISTS)) ;; One active request at a time
    (asserts! (> (len requested-skills) u0) (err ERR_INVALID_SKILL))
    (map-set mentee-requests
      { mentee: caller }
      {
        requested-skills: requested-skills,
        preferences: preferences,
        min-mentor-reputation: min-reputation,
        requested-at: block-height,
        active: true
      }
    )
    (ok true)
  )
)

(define-public (process-match (mentee principal))
  (let
    (
      (caller tx-sender)
      (request (unwrap! (map-get? mentee-requests {mentee: mentee}) (err ERR_NO_AVAILABILITY)))
      (mentee-skills (get requested-skills request))
      (min-rep (get min-mentor-reputation request))
      ;; Simulate finding best mentor; in real, iterate over available mentors
      (best-mentor caller) ;; For test, assume caller is mentor
      (mentor-avail (unwrap! (map-get? mentor-availability {mentor: best-mentor}) (err ERR_NO_AVAILABILITY)))
      (mentor-skills (get preferred-skills mentor-avail))
      (mentor-rep (get-reputation best-mentor))
      (score (calculate-match-score mentee-skills mentor-skills mentor-rep))
      (new-id (+ (var-get last-match-id) u1))
    )
    (asserts! (not (var-get paused)) (err ERR_NOT_AUTHORIZED))
    (asserts! (is-eq caller (var-get admin)) (err ERR_NOT_AUTHORIZED)) ;; Or automate
    (asserts! (get active request) (err ERR_INVALID_REQUEST))
    (asserts! (get available mentor-avail) (err ERR_NO_AVAILABILITY))
    (asserts! (>= mentor-rep min-rep) (err ERR_INSUFFICIENT_REPUTATION))
    (asserts! (< (get current-mentees mentor-avail) (get max-mentees mentor-avail)) (err ERR_NO_AVAILABILITY))
    (map-set matches
      { match-id: new-id }
      {
        mentor: best-mentor,
        mentee: mentee,
        skills-matched: mentee-skills, ;; Simplified
        score: score,
        created-at: block-height,
        status: "pending",
        expiry: (+ block-height MATCH_EXPIRY_BLOCKS)
      }
    )
    (var-set last-match-id new-id)
    (map-set mentor-availability {mentor: best-mentor} (merge mentor-avail {current-mentees: (+ (get current-mentees mentor-avail) u1)}))
    (map-delete mentee-requests {mentee: mentee})
    ;; Update user-matches
    (let ((mentee-matches (default-to {match-ids: (list)} (map-get? user-matches {user: mentee}))))
      (map-set user-matches {user: mentee} {match-ids: (append (get match-ids mentee-matches) new-id)})
    )
    (let ((mentor-matches (default-to {match-ids: (list)} (map-get? user-matches {user: best-mentor}))))
      (map-set user-matches {user: best-mentor} {match-ids: (append (get match-ids mentor-matches) new-id)})
    )
    (ok new-id)
  )
)

(define-public (accept-match (match-id uint))
  (let
    (
      (caller tx-sender)
      (match (unwrap! (map-get? matches {match-id: match-id}) (err ERR_MATCH_NOT_FOUND)))
    )
    (asserts! (not (var-get paused)) (err ERR_NOT_AUTHORIZED))
    (asserts! (or (is-eq caller (get mentor match)) (is-eq caller (get mentee match))) (err ERR_NOT_AUTHORIZED))
    (asserts! (is-eq (get status match) "pending") (err ERR_INVALID_REQUEST))
    (asserts! (< block-height (get expiry match)) (err ERR_MATCH_EXPIRED))
    (map-set matches {match-id: match-id} (merge match {status: "accepted"}))
    (ok true)
  )
)

(define-public (reject-match (match-id uint))
  (let
    (
      (caller tx-sender)
      (match (unwrap! (map-get? matches {match-id: match-id}) (err ERR_MATCH_NOT_FOUND)))
      (mentor-avail (unwrap! (map-get? mentor-availability {mentor: (get mentor match)}) (err ERR_NO_AVAILABILITY)))
    )
    (asserts! (not (var-get paused)) (err ERR_NOT_AUTHORIZED))
    (asserts! (or (is-eq caller (get mentor match)) (is-eq caller (get mentee match))) (err ERR_NOT_AUTHORIZED))
    (asserts! (is-eq (get status match) "pending") (err ERR_INVALID_REQUEST))
    (map-set matches {match-id: match-id} (merge match {status: "rejected"}))
    (map-set mentor-availability {mentor: (get mentor match)} (merge mentor-avail {current-mentees: (- (get current-mentees mentor-avail) u1)}))
    (ok true)
  )
)

(define-public (complete-match (match-id uint))
  (let
    (
      (caller tx-sender)
      (match (unwrap! (map-get? matches {match-id: match-id}) (err ERR_MATCH_NOT_FOUND)))
    )
    (asserts! (not (var-get paused)) (err ERR_NOT_AUTHORIZED))
    (asserts! (is-eq caller (get mentor match)) (err ERR_NOT_AUTHORIZED))
    (asserts! (is-eq (get status match) "accepted") (err ERR_INVALID_REQUEST))
    (map-set matches {match-id: match-id} (merge match {status: "completed"}))
    (ok true)
  )
)

(define-public (pause-contract)
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR_NOT_AUTHORIZED))
    (var-set paused true)
    (ok true)
  )
)

(define-public (unpause-contract)
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR_NOT_AUTHORIZED))
    (var-set paused false)
    (ok true)
  )
)

(define-public (set-skill-weight (skill-id uint) (weight uint))
  (begin
    (asserts! (is-eq tx-sender (var-get admin)) (err ERR_NOT_AUTHORIZED))
    (asserts! (> weight u0) (err ERR_INVALID_REQUEST))
    (map-set skill-scores {skill-id: skill-id} {weight: weight})
    (ok true)
  )
)

;; Read-Only Functions
(define-read-only (get-mentor-availability (mentor principal))
  (map-get? mentor-availability {mentor: mentor})
)

(define-read-only (get-mentee-request (mentee principal))
  (map-get? mentee-requests {mentee: mentee})
)

(define-read-only (get-match-details (match-id uint))
  (map-get? matches {match-id: match-id})
)

(define-read-only (get-user-matches (user principal))
  (default-to (list) (get match-ids (map-get? user-matches {user: user})))
)

(define-read-only (is-contract-paused)
  (var-get paused)
)

(define-read-only (get-last-match-id)
  (var-get last-match-id)
)

(define-read-only (get-skill-weight (skill-id uint))
  (get weight (map-get? skill-scores {skill-id: skill-id}))
)