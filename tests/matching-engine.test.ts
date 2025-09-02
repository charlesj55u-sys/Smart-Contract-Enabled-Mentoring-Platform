import { describe, expect, it, vi, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface Availability {
  available: boolean;
  timeSlots: number[];
  maxMentees: number;
  currentMentees: number;
  preferredSkills: number[];
}

interface Request {
  requestedSkills: number[];
  preferences: string;
  minMentorReputation: number;
  requestedAt: number;
  active: boolean;
}

interface Match {
  mentor: string;
  mentee: string;
  skillsMatched: number[];
  score: number;
  createdAt: number;
  status: string;
  expiry: number;
}

interface ContractState {
  mentorAvailability: Map<string, Availability>;
  menteeRequests: Map<string, Request>;
  matches: Map<number, Match>;
  userMatches: Map<string, { matchIds: number[] }>;
  skillScores: Map<number, { weight: number }>;
  lastMatchId: number;
  admin: string;
  paused: boolean;
}

// Mock contract implementation
class MatchingEngineMock {
  private state: ContractState = {
    mentorAvailability: new Map(),
    menteeRequests: new Map(),
    matches: new Map(),
    userMatches: new Map(),
    skillScores: new Map(),
    lastMatchId: 0,
    admin: "deployer",
    paused: false,
  };

  private ERR_NOT_AUTHORIZED = 100;
  private ERR_INVALID_ROLE = 101;
  private ERR_NOT_VERIFIED = 102;
  private ERR_NO_AVAILABILITY = 103;
  private ERR_MATCH_EXISTS = 104;
  private ERR_INVALID_REQUEST = 105;
  private ERR_MATCH_NOT_FOUND = 106;
  private ERR_INSUFFICIENT_REPUTATION = 107;
  private ERR_INVALID_SKILL = 108;
  private ERR_MATCH_EXPIRED = 109;
  private MATCH_EXPIRY_BLOCKS = 144;
  private MIN_REPUTATION_THRESHOLD = 50;
  private MAX_SKILLS = 10;

  // Simulate block-height
  private currentBlockHeight = 1000;

  private setBlockHeight(height: number) {
    this.currentBlockHeight = height;
  }

  getMentorAvailability(mentor: string): ClarityResponse<Availability | null> {
    return { ok: true, value: this.state.mentorAvailability.get(mentor) ?? null };
  }

  getMenteeRequest(mentee: string): ClarityResponse<Request | null> {
    return { ok: true, value: this.state.menteeRequests.get(mentee) ?? null };
  }

  getMatchDetails(matchId: number): ClarityResponse<Match | null> {
    return { ok: true, value: this.state.matches.get(matchId) ?? null };
  }

  getUserMatches(user: string): ClarityResponse<number[]> {
    return { ok: true, value: this.state.userMatches.get(user)?.matchIds ?? [] };
  }

  isContractPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.paused };
  }

  getLastMatchId(): ClarityResponse<number> {
    return { ok: true, value: this.state.lastMatchId };
  }

  getSkillWeight(skillId: number): ClarityResponse<number | null> {
    return { ok: true, value: this.state.skillScores.get(skillId)?.weight ?? null };
  }

  setMentorAvailability(
    caller: string,
    available: boolean,
    timeSlots: number[],
    maxMentees: number,
    preferredSkills: number[]
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    // Simulate is-mentor and is-verified
    if (caller !== "mentor1") {
      return { ok: false, value: this.ERR_INVALID_ROLE };
    }
    if (maxMentees <= 0) {
      return { ok: false, value: this.ERR_INVALID_REQUEST };
    }
    const existing = this.state.mentorAvailability.get(caller) ?? {
      currentMentees: 0,
    };
    this.state.mentorAvailability.set(caller, {
      available,
      timeSlots,
      maxMentees,
      currentMentees: existing.currentMentees,
      preferredSkills,
    });
    return { ok: true, value: true };
  }

  submitMenteeRequest(
    caller: string,
    requestedSkills: number[],
    preferences: string,
    minReputation: number
  ): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (caller !== "mentee1") {
      return { ok: false, value: this.ERR_INVALID_ROLE };
    }
    if (this.state.menteeRequests.has(caller)) {
      return { ok: false, value: this.ERR_MATCH_EXISTS };
    }
    if (requestedSkills.length === 0) {
      return { ok: false, value: this.ERR_INVALID_SKILL };
    }
    this.state.menteeRequests.set(caller, {
      requestedSkills,
      preferences,
      minMentorReputation: minReputation,
      requestedAt: this.currentBlockHeight,
      active: true,
    });
    return { ok: true, value: true };
  }

  processMatch(caller: string, mentee: string): ClarityResponse<number> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    const request = this.state.menteeRequests.get(mentee);
    if (!request || !request.active) {
      return { ok: false, value: this.ERR_INVALID_REQUEST };
    }
    const bestMentor = "mentor1"; // Simulated
    const mentorAvail = this.state.mentorAvailability.get(bestMentor);
    if (!mentorAvail || !mentorAvail.available) {
      return { ok: false, value: this.ERR_NO_AVAILABILITY };
    }
    const mentorRep = 100; // Simulated
    if (mentorRep < request.minMentorReputation) {
      return { ok: false, value: this.ERR_INSUFFICIENT_REPUTATION };
    }
    if (mentorAvail.currentMentees >= mentorAvail.maxMentees) {
      return { ok: false, value: this.ERR_NO_AVAILABILITY };
    }
    const score = request.requestedSkills.length * 10 + mentorRep / 10; // Simplified
    const newId = this.state.lastMatchId + 1;
    this.state.matches.set(newId, {
      mentor: bestMentor,
      mentee,
      skillsMatched: request.requestedSkills,
      score,
      createdAt: this.currentBlockHeight,
      status: "pending",
      expiry: this.currentBlockHeight + this.MATCH_EXPIRY_BLOCKS,
    });
    this.state.lastMatchId = newId;
    this.state.mentorAvailability.set(bestMentor, {
      ...mentorAvail,
      currentMentees: mentorAvail.currentMentees + 1,
    });
    this.state.menteeRequests.delete(mentee);

    const menteeMatches = this.state.userMatches.get(mentee)?.matchIds ?? [];
    this.state.userMatches.set(mentee, { matchIds: [...menteeMatches, newId] });

    const mentorMatches = this.state.userMatches.get(bestMentor)?.matchIds ?? [];
    this.state.userMatches.set(bestMentor, { matchIds: [...mentorMatches, newId] });

    return { ok: true, value: newId };
  }

  acceptMatch(caller: string, matchId: number): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    const match = this.state.matches.get(matchId);
    if (!match) {
      return { ok: false, value: this.ERR_MATCH_NOT_FOUND };
    }
    if (caller !== match.mentor && caller !== match.mentee) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (match.status !== "pending") {
      return { ok: false, value: this.ERR_INVALID_REQUEST };
    }
    if (this.currentBlockHeight >= match.expiry) {
      return { ok: false, value: this.ERR_MATCH_EXPIRED };
    }
    this.state.matches.set(matchId, { ...match, status: "accepted" });
    return { ok: true, value: true };
  }

  rejectMatch(caller: string, matchId: number): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    const match = this.state.matches.get(matchId);
    if (!match) {
      return { ok: false, value: this.ERR_MATCH_NOT_FOUND };
    }
    if (caller !== match.mentor && caller !== match.mentee) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (match.status !== "pending") {
      return { ok: false, value: this.ERR_INVALID_REQUEST };
    }
    const mentorAvail = this.state.mentorAvailability.get(match.mentor)!;
    this.state.mentorAvailability.set(match.mentor, {
      ...mentorAvail,
      currentMentees: mentorAvail.currentMentees - 1,
    });
    this.state.matches.set(matchId, { ...match, status: "rejected" });
    return { ok: true, value: true };
  }

  completeMatch(caller: string, matchId: number): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    const match = this.state.matches.get(matchId);
    if (!match) {
      return { ok: false, value: this.ERR_MATCH_NOT_FOUND };
    }
    if (caller !== match.mentor) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (match.status !== "accepted") {
      return { ok: false, value: this.ERR_INVALID_REQUEST };
    }
    this.state.matches.set(matchId, { ...match, status: "completed" });
    return { ok: true, value: true };
  }

  pauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.paused = false;
    return { ok: true, value: true };
  }

  setSkillWeight(caller: string, skillId: number, weight: number): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (weight <= 0) {
      return { ok: false, value: this.ERR_INVALID_REQUEST };
    }
    this.state.skillScores.set(skillId, { weight });
    return { ok: true, value: true };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  mentor1: "mentor1",
  mentee1: "mentee1",
};

describe("MatchingEngine Contract", () => {
  let contract: MatchingEngineMock;

  beforeEach(() => {
    contract = new MatchingEngineMock();
    (contract as any).setBlockHeight(1000); // Type assertion for private method
    vi.resetAllMocks();
  });

  it("should allow mentor to set availability", () => {
    const result = contract.setMentorAvailability(
      accounts.mentor1,
      true,
      [1001, 1002],
      5,
      [1, 2]
    );
    expect(result).toEqual({ ok: true, value: true });

    const avail = contract.getMentorAvailability(accounts.mentor1);
    expect(avail).toEqual({
      ok: true,
      value: {
        available: true,
        timeSlots: [1001, 1002],
        maxMentees: 5,
        currentMentees: 0,
        preferredSkills: [1, 2],
      },
    });
  });

  it("should prevent non-mentor from setting availability", () => {
    const result = contract.setMentorAvailability(
      accounts.mentee1,
      true,
      [1001],
      5,
      [1]
    );
    expect(result).toEqual({ ok: false, value: 101 });
  });

  it("should allow mentee to submit request", () => {
    const result = contract.submitMenteeRequest(
      accounts.mentee1,
      [1, 2],
      "Prefer evening slots",
      80
    );
    expect(result).toEqual({ ok: true, value: true });

    const request = contract.getMenteeRequest(accounts.mentee1);
    expect(request).toEqual({
      ok: true,
      value: expect.objectContaining({
        requestedSkills: [1, 2],
        minMentorReputation: 80,
        active: true,
      }),
    });
  });

  it("should prevent duplicate requests", () => {
    contract.submitMenteeRequest(accounts.mentee1, [1], "Test", 50);

    const duplicate = contract.submitMenteeRequest(accounts.mentee1, [2], "Duplicate", 60);
    expect(duplicate).toEqual({ ok: false, value: 104 });
  });

  it("should process match successfully", () => {
    contract.setMentorAvailability(accounts.mentor1, true, [1001], 5, [1, 2]);
    contract.submitMenteeRequest(accounts.mentee1, [1, 2], "Test", 50);

    const matchResult = contract.processMatch(accounts.deployer, accounts.mentee1);
    expect(matchResult.ok).toBe(true);
    const matchId = matchResult.value as number;

    const matchDetails = contract.getMatchDetails(matchId);
    expect(matchDetails).toEqual({
      ok: true,
      value: expect.objectContaining({
        mentor: "mentor1",
        mentee: "mentee1",
        status: "pending",
      }),
    });

    const userMatches = contract.getUserMatches(accounts.mentee1);
    expect(userMatches.value).toContain(matchId);
  });

  it("should prevent processing match with insufficient reputation", () => {
    contract.setMentorAvailability(accounts.mentor1, true, [1001], 5, [1]);
    contract.submitMenteeRequest(accounts.mentee1, [1], "Test", 200); // High min rep

    const matchResult = contract.processMatch(accounts.deployer, accounts.mentee1);
    expect(matchResult).toEqual({ ok: false, value: 107 });
  });

  it("should allow accepting match", () => {
    contract.setMentorAvailability(accounts.mentor1, true, [1001], 5, [1]);
    contract.submitMenteeRequest(accounts.mentee1, [1], "Test", 50);
    const matchResult = contract.processMatch(accounts.deployer, accounts.mentee1);
    const matchId = matchResult.value as number;

    const acceptResult = contract.acceptMatch(accounts.mentee1, matchId);
    expect(acceptResult).toEqual({ ok: true, value: true });

    const updatedMatch = contract.getMatchDetails(matchId);
    expect(updatedMatch.value?.status).toBe("accepted");
  });

  it("should prevent accepting expired match", () => {
    contract.setMentorAvailability(accounts.mentor1, true, [1001], 5, [1]);
    contract.submitMenteeRequest(accounts.mentee1, [1], "Test", 50);
    const matchResult = contract.processMatch(accounts.deployer, accounts.mentee1);
    const matchId = matchResult.value as number;

    (contract as any).setBlockHeight(2000); // Beyond expiry

    const acceptResult = contract.acceptMatch(accounts.mentee1, matchId);
    expect(acceptResult).toEqual({ ok: false, value: 109 });
  });

  it("should allow rejecting match and update current mentees", () => {
    contract.setMentorAvailability(accounts.mentor1, true, [1001], 5, [1]);
    contract.submitMenteeRequest(accounts.mentee1, [1], "Test", 50);
    const matchResult = contract.processMatch(accounts.deployer, accounts.mentee1);
    const matchId = matchResult.value as number;

    const rejectResult = contract.rejectMatch(accounts.mentee1, matchId);
    expect(rejectResult).toEqual({ ok: true, value: true });

    const updatedMatch = contract.getMatchDetails(matchId);
    expect(updatedMatch.value?.status).toBe("rejected");

    const avail = contract.getMentorAvailability(accounts.mentor1);
    expect(avail.value?.currentMentees).toBe(0);
  });

  it("should allow completing match", () => {
    contract.setMentorAvailability(accounts.mentor1, true, [1001], 5, [1]);
    contract.submitMenteeRequest(accounts.mentee1, [1], "Test", 50);
    const matchResult = contract.processMatch(accounts.deployer, accounts.mentee1);
    const matchId = matchResult.value as number;
    contract.acceptMatch(accounts.mentee1, matchId);

    const completeResult = contract.completeMatch(accounts.mentor1, matchId);
    expect(completeResult).toEqual({ ok: true, value: true });

    const updatedMatch = contract.getMatchDetails(matchId);
    expect(updatedMatch.value?.status).toBe("completed");
  });

  it("should pause and unpause contract", () => {
    const pauseResult = contract.pauseContract(accounts.deployer);
    expect(pauseResult).toEqual({ ok: true, value: true });
    expect(contract.isContractPaused()).toEqual({ ok: true, value: true });

    const setAvailDuringPause = contract.setMentorAvailability(
      accounts.mentor1,
      true,
      [1001],
      5,
      [1]
    );
    expect(setAvailDuringPause).toEqual({ ok: false, value: 100 });

    const unpauseResult = contract.unpauseContract(accounts.deployer);
    expect(unpauseResult).toEqual({ ok: true, value: true });
    expect(contract.isContractPaused()).toEqual({ ok: true, value: false });
  });

  it("should set skill weight", () => {
    const setResult = contract.setSkillWeight(accounts.deployer, 1, 20);
    expect(setResult).toEqual({ ok: true, value: true });

    const weight = contract.getSkillWeight(1);
    expect(weight).toEqual({ ok: true, value: 20 });
  });
});