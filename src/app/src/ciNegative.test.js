// Temporary: proves CI goes red when a test fails. Do not merge.
test('CI negative check: this test should fail', () => {
    expect(1 + 1).toBe(3);
});
